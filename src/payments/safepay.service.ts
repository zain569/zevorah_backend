import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { DataSource, Repository } from 'typeorm';
import { EmailService } from '../email/email.service.js';
import { Coupon, InventoryHistory, OrderStatusHistory } from '../catalog/platform.entity.js';
import { Order } from '../catalog/order.entity.js';
import { Product } from '../catalog/product.entity.js';

type SafepayEnvironment = 'sandbox' | 'production' | 'development';

type SafepayConfig = {
  apiKey: string;
  environment: SafepayEnvironment;
  secretKey: string;
  webhookSecret: string;
};

type CancellationOutcome = {
  wasPaid: boolean;
  cancelledOrder: Pick<Order, 'email' | 'orderNumber' | 'total'> | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

@Injectable()
export class SafepayService {
  private readonly logger = new Logger(SafepayService.name);

  constructor(
    private readonly configService: ConfigService,
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    private readonly dataSource: DataSource,
    private readonly emailService: EmailService,
  ) {}

  async createCheckout(orderId: string, total: string): Promise<string> {
    const config = this.getConfig();
    const totalInMinorUnits = Math.round(Number(total) * 100);
    if (!Number.isSafeInteger(totalInMinorUnits) || totalInMinorUnits < 1) {
      throw new BadRequestException('Order total is invalid for Safepay');
    }

    const backendUrl = this.requiredBaseUrl('BACKEND_PUBLIC_URL');
    const frontendUrl = this.requiredBaseUrl('FRONTEND_URL');
    const apiUrl = this.apiUrl(config.environment);
    const response = await fetch(`${apiUrl}/order/payments/v3/`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'X-SFPY-MERCHANT-SECRET': config.secretKey,
      },
      body: JSON.stringify({
        merchant_api_key: config.apiKey,
        intent: 'CYBERSOURCE',
        mode: 'payment',
        entry_mode: 'raw',
        currency: 'PKR',
        amount: totalInMinorUnits,
        metadata: { source: 'zevorah', order_id: orderId },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      this.logger.error(`Safepay payment initialization returned HTTP ${response.status}`);
      throw new ServiceUnavailableException('Safepay could not initialize this payment');
    }

    let responseBody: unknown;
    try {
      responseBody = await response.json();
    } catch {
      throw new ServiceUnavailableException('Safepay returned an invalid payment response');
    }
    const responseData = isRecord(responseBody) && isRecord(responseBody.data)
      ? responseBody.data
      : null;
    const trackerData = responseData && isRecord(responseData.tracker)
      ? responseData.tracker
      : null;
    const tracker = trackerData?.token;
    if (typeof tracker !== 'string' || tracker.length < 1 || tracker.length > 120) {
      throw new ServiceUnavailableException('Safepay returned an invalid payment tracker');
    }

    const tokenResponse = await fetch(`${apiUrl}/client/passport/v1/token`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'X-SFPY-MERCHANT-SECRET': config.secretKey,
      },
      body: '{}',
      signal: AbortSignal.timeout(10_000),
    });
    if (!tokenResponse.ok) {
      this.logger.error(`Safepay authentication token request returned HTTP ${tokenResponse.status}`);
      throw new ServiceUnavailableException('Safepay could not prepare the hosted checkout');
    }
    let tokenBody: unknown;
    try {
      tokenBody = await tokenResponse.json();
    } catch {
      throw new ServiceUnavailableException('Safepay returned an invalid checkout token response');
    }
    const timeBasedToken = isRecord(tokenBody) ? tokenBody.data : null;
    if (typeof timeBasedToken !== 'string' || !timeBasedToken) {
      throw new ServiceUnavailableException('Safepay returned an invalid checkout token');
    }

    const order = await this.orders.findOneBy({ id: orderId });
    if (!order || order.paymentMethod !== 'SAFEPAY' || order.paymentStatus !== 'PENDING') {
      throw new NotFoundException('Pending Safepay order not found');
    }
    order.safepayTracker = tracker;
    await this.orders.save(order);

    const cancelUrl = new URL('/api/payments/safepay/cancel', backendUrl);
    cancelUrl.searchParams.set('orderId', order.id);
    const redirectUrl = new URL('/payment/result', frontendUrl);
    redirectUrl.searchParams.set('orderId', order.id);
    const checkoutUrl = this.checkoutUrl(config.environment);
    const params = new URLSearchParams({
      tracker,
      tbt: timeBasedToken,
      cancel_url: cancelUrl.toString(),
      environment: config.environment,
      order_id: order.id,
      redirect_url: redirectUrl.toString(),
      source: 'hosted',
    });
    return `${checkoutUrl}?${params.toString()}`;
  }

  async handleReturn(tracker: string | undefined) {
    const frontendUrl = this.requiredBaseUrl('FRONTEND_URL');
    const resultUrl = new URL('/payment/result', frontendUrl);
    if (!tracker || tracker.length > 120) {
      resultUrl.searchParams.set('payment', 'unverified');
      return { url: resultUrl.toString(), statusCode: 302 };
    }

    const order = await this.orders.findOneBy({ safepayTracker: tracker });
    if (!order) {
      resultUrl.searchParams.set('payment', 'unverified');
      return { url: resultUrl.toString(), statusCode: 302 };
    }

    resultUrl.searchParams.set('orderId', order.id);
    return { url: resultUrl.toString(), statusCode: 302 };
  }

  async handleCancel(orderId: string | undefined) {
    const frontendUrl = this.requiredBaseUrl('FRONTEND_URL');
    const validOrderId = orderId && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(orderId)
      ? orderId
      : undefined;
    const cancellation = validOrderId
      ? await this.cancelPendingOrder(validOrderId)
      : { wasPaid: false, cancelledOrder: null };
    if (cancellation.wasPaid && validOrderId) {
      const resultUrl = new URL('/payment/result', frontendUrl);
      resultUrl.searchParams.set('orderId', validOrderId);
      return { url: resultUrl.toString(), statusCode: 302 };
    }

    const cancelledCustomerEmail = cancellation.cancelledOrder?.email;
    if (cancellation.cancelledOrder && cancelledCustomerEmail) {
      const order = cancellation.cancelledOrder;
      await this.sendPaymentEmail(cancelledCustomerEmail, `Payment not completed for order ${order.orderNumber}`, [
        `We couldn’t complete payment for order ${order.orderNumber}. The order has been cancelled and no payment was confirmed.`,
        `Order total: PKR ${order.total}.`,
        'You can return to checkout and place the order again if you still want these items.',
      ]);
    }

    const checkoutUrl = new URL('/checkout', frontendUrl);
    checkoutUrl.searchParams.set('payment', 'cancelled');
    if (validOrderId) checkoutUrl.searchParams.set('orderId', validOrderId);
    return { url: checkoutUrl.toString(), statusCode: 302 };
  }

  private async cancelPendingOrder(orderId: string): Promise<CancellationOutcome> {
    return this.dataSource.transaction(async (manager) => {
      const orders = manager.getRepository(Order);
      const order = await orders.findOne({
        where: { id: orderId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order || order.paymentMethod !== 'SAFEPAY') {
        return { wasPaid: false, cancelledOrder: null };
      }
      if (order.paymentStatus === 'PAID') return { wasPaid: true, cancelledOrder: null };
      if (order.status !== 'PENDING' || order.paymentStatus !== 'PENDING' || order.stockRestoredAt) {
        return { wasPaid: false, cancelledOrder: null };
      }

      for (const item of order.items) {
        const product = await manager.getRepository(Product).findOne({
          where: { id: item.productId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!product) continue;
        product.stock += item.quantity;
        await manager.getRepository(Product).save(product);
        await manager.getRepository(InventoryHistory).save({
          productId: product.id,
          quantityChange: item.quantity,
          stockAfter: product.stock,
          reason: `Safepay checkout cancelled for ${order.orderNumber}`,
        });
      }

      if (order.couponCode) {
        const coupon = await manager.getRepository(Coupon).findOne({
          where: { code: order.couponCode },
          lock: { mode: 'pessimistic_write' },
        });
        if (coupon && coupon.usedCount > 0) {
          coupon.usedCount -= 1;
          await manager.getRepository(Coupon).save(coupon);
        }
      }

      order.paymentStatus = 'FAILED';
      order.status = 'CANCELLED';
      order.idempotencyKey = null;
      order.stockRestoredAt = new Date();
      order.cancellationReason = 'Safepay checkout cancelled';
      await orders.save(order);
      await manager.getRepository(OrderStatusHistory).save({
        orderId: order.id,
        fromStatus: 'PENDING',
        toStatus: 'CANCELLED',
        note: order.cancellationReason,
      });
      return {
        wasPaid: false,
        cancelledOrder: { email: order.email, orderNumber: order.orderNumber, total: order.total },
      };
    });
  }

  async handleWebhook(rawBody: Buffer | undefined, signature: string | undefined) {
    if (!rawBody?.length || !signature || !/^[a-f0-9]{128}$/i.test(signature)) {
      throw new BadRequestException('Safepay webhook signature or body is missing');
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw new BadRequestException('Safepay webhook body is invalid JSON');
    }
    if (!isRecord(payload) || !isRecord(payload.data)) {
      throw new BadRequestException('Safepay webhook data is missing');
    }

    const data = payload.data;
    const signedData = Buffer.from(JSON.stringify(payload));
    const expectedSignature = createHmac('sha512', this.webhookSecret())
      .update(signedData)
      .digest();
    const receivedSignature = Buffer.from(signature, 'hex');
    if (
      receivedSignature.length !== expectedSignature.length ||
      !timingSafeEqual(receivedSignature, expectedSignature)
    ) {
      throw new BadRequestException('Safepay webhook signature is invalid');
    }

    const notification = isRecord(data.notification)
      ? data.notification
      : isRecord(payload.notification)
        ? payload.notification
        : null;
    const eventId = this.eventId(payload.token, rawBody);
    const eventType = this.eventType(payload.type, notification?.type);

    const outcome = await this.dataSource.transaction(async (manager) => {
      const insertedEvents = await manager.query(
        `INSERT INTO "safepay_webhook_events" ("event_id", "event_type")
         VALUES ($1, $2)
         ON CONFLICT ("event_id") DO NOTHING
         RETURNING "event_id"`,
        [eventId, eventType],
      );
      if (!Array.isArray(insertedEvents) || insertedEvents.length === 0) {
        return { result: { received: true, duplicate: true }, paidOrder: null };
      }

      const paymentData = notification ?? data;
      const isPaidEvent = notification
        ? notification.state === 'PAID'
        : eventType === 'payment.succeeded' && data.state === 'TRACKER_ENDED';
      if (!isPaidEvent) {
        return { result: { received: true, duplicate: false }, paidOrder: null };
      }

      const tracker = paymentData.tracker;
      const metadata = isRecord(paymentData.metadata) ? paymentData.metadata : null;
      const orderId = metadata?.order_id;
      if (typeof tracker !== 'string' || typeof orderId !== 'string') {
        throw new BadRequestException('Safepay paid event is missing its order reference');
      }

      const order = await manager.getRepository(Order).findOne({
        where: { id: orderId, safepayTracker: tracker },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order || order.paymentMethod !== 'SAFEPAY') {
        this.logger.warn('Verified Safepay payment event did not match a pending store order');
        return { result: { received: true, duplicate: false }, paidOrder: null };
      }

      const receivedAmount = Number(paymentData.amount);
      const expectedAmount = Math.round(Number(order.total) * 100);
      if (
        paymentData.currency !== 'PKR' ||
        !Number.isSafeInteger(receivedAmount) ||
        receivedAmount !== expectedAmount
      ) {
        throw new BadRequestException('Safepay payment amount does not match the order');
      }

      const paidOrder = order.paymentStatus !== 'PAID'
        ? { email: order.email, orderNumber: order.orderNumber, total: order.total }
        : null;
      if (paidOrder) {
        order.paymentStatus = 'PAID';
        await manager.getRepository(Order).save(order);
      }
      return { result: { received: true, duplicate: false }, paidOrder };
    });
    const paidCustomerEmail = outcome.paidOrder?.email;
    if (outcome.paidOrder && paidCustomerEmail) {
      const order = outcome.paidOrder;
      await this.sendPaymentEmail(paidCustomerEmail, `Payment confirmed for order ${order.orderNumber}`, [
        `Safepay confirmed payment for order ${order.orderNumber}.`,
        `Amount paid: PKR ${order.total}.`,
        'Thank you for shopping with ZEVORAH.',
      ]);
    }
    return outcome.result;
  }

  private async sendPaymentEmail(to: string, title: string, paragraphs: string[]): Promise<void> {
    try {
      await this.emailService.sendBrandedEmail(to, {
        title,
        preheader: title,
        paragraphs,
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown email error';
      this.logger.error(`Safepay payment email delivery failed (${reason})`);
    }
  }

  private getConfig(): SafepayConfig {
    const environment = this.configService.get<string>('SAFEPAY_ENV')?.trim();
    const apiKey = this.configService.get<string>('SAFEPAY_API_KEY')?.trim();
    const secretKey = this.configService.get<string>('SAFEPAY_SECRET_KEY')?.trim();
    const webhookSecret = this.configService.get<string>('SAFEPAY_WEBHOOK_SECRET')?.trim();
    if (
      !apiKey ||
      !secretKey ||
      !webhookSecret ||
      !environment ||
      !['sandbox', 'production', 'development'].includes(environment)
    ) {
      throw new ServiceUnavailableException('Safepay is not fully configured on the backend');
    }
    return {
      apiKey,
      environment: environment as SafepayEnvironment,
      secretKey,
      webhookSecret,
    };
  }

  private webhookSecret(): string {
    const secret = this.configService.get<string>('SAFEPAY_WEBHOOK_SECRET')?.trim();
    if (!secret) throw new ServiceUnavailableException('Safepay webhook verification is not configured');
    return secret;
  }

  private eventId(value: unknown, rawBody: Buffer): string {
    if (typeof value === 'string' && value.length > 0 && value.length <= 255) return value;
    return createHash('sha256').update(rawBody).digest('hex');
  }

  private eventType(value: unknown, notificationType: unknown): string {
    const eventType = typeof value === 'string' ? value : notificationType;
    return typeof eventType === 'string' && eventType.length <= 120
      ? eventType
      : 'unknown';
  }

  private requiredBaseUrl(key: 'BACKEND_PUBLIC_URL' | 'FRONTEND_URL'): URL {
    const configured = this.configService.get<string>(key)?.split(',')[0]?.trim();
    if (!configured) {
      throw new ServiceUnavailableException(`${key} is required for Safepay checkout`);
    }
    let url: URL;
    try {
      url = new URL(configured);
    } catch {
      throw new ServiceUnavailableException(`${key} must be a valid HTTP or HTTPS URL`);
    }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      throw new ServiceUnavailableException(`${key} must be a valid HTTP or HTTPS URL`);
    }
    return new URL(url.origin);
  }

  private apiUrl(environment: SafepayEnvironment): string {
    if (environment === 'production') return 'https://api.getsafepay.com';
    if (environment === 'development') return 'https://dev.api.getsafepay.com';
    return 'https://sandbox.api.getsafepay.com';
  }

  private checkoutUrl(environment: SafepayEnvironment): string {
    if (environment === 'production') return 'https://getsafepay.com/checkout/pay';
    if (environment === 'development') return 'https://dev.api.getsafepay.com/checkout/pay';
    return 'https://sandbox.api.getsafepay.com/checkout/pay';
  }
}
