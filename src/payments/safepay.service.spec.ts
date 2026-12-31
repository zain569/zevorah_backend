import { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';
import type { DataSource, Repository } from 'typeorm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Coupon, InventoryHistory, OrderStatusHistory } from '../catalog/platform.entity.js';
import { Order } from '../catalog/order.entity.js';
import { Product } from '../catalog/product.entity.js';
import { SafepayService } from './safepay.service.js';

const orderId = 'c0a80123-4567-489a-8abc-123456789abc';
const configValues: Record<string, string> = {
  SAFEPAY_ENV: 'sandbox',
  SAFEPAY_API_KEY: 'test-api-key',
  SAFEPAY_SECRET_KEY: 'test-secret-key',
  SAFEPAY_WEBHOOK_SECRET: 'test-webhook-secret',
  BACKEND_PUBLIC_URL: 'https://backend.example.test',
  FRONTEND_URL: 'https://shop.example.test',
};

function makeService(
  options: {
    order?: Partial<Order>;
    insertedEvents?: Array<{ event_id: string }>;
  } = {},
) {
  const order = {
    id: orderId,
    paymentMethod: 'SAFEPAY',
    paymentStatus: 'PENDING',
    status: 'PENDING',
    items: [],
    couponCode: null,
    idempotencyKey: 'checkout-test',
    stockRestoredAt: null,
    total: '1250.00',
    safepayTracker: 'track-test',
    ...options.order,
  } as Order;
  const product = { id: 'product-test', stock: 3 };
  const coupon = { code: 'SAVE', usedCount: 1 };
  const orders = {
    findOneBy: vi.fn().mockResolvedValue(order),
    findOne: vi.fn().mockResolvedValue(order),
    save: vi.fn().mockImplementation(async (value: Order) => value),
  };
  const productRepository = {
    findOne: vi.fn().mockResolvedValue(product),
    save: vi.fn().mockImplementation(async (value: typeof product) => value),
  };
  const couponRepository = {
    findOne: vi.fn().mockResolvedValue(coupon),
    save: vi.fn().mockImplementation(async (value: typeof coupon) => value),
  };
  const historyRepository = { save: vi.fn().mockImplementation(async (value: unknown) => value) };
  const manager = {
    query: vi.fn().mockResolvedValue(options.insertedEvents ?? [{ event_id: 'event-test' }]),
    getRepository: vi.fn((entity: unknown) => {
      if (entity === Order) return orders;
      if (entity === Product) return productRepository;
      if (entity === Coupon) return couponRepository;
      return historyRepository;
    }),
  };
  const dataSource = {
    transaction: vi.fn(async (callback: (value: typeof manager) => unknown) => callback(manager)),
  };
  const configService = {
    get: vi.fn((key: string) => configValues[key]),
  };
  const emailService = { sendBrandedEmail: vi.fn().mockResolvedValue('email-test') };
  const service = new SafepayService(
    configService as unknown as ConfigService,
    orders as unknown as Repository<Order>,
    dataSource as unknown as DataSource,
    emailService as never,
  );
  return {
    coupon,
    couponRepository,
    dataSource,
    emailService,
    historyRepository,
    manager,
    order,
    orders,
    product,
    productRepository,
    service,
  };
}

function signedWebhook(payload: Record<string, unknown>) {
  const rawBody = Buffer.from(JSON.stringify(payload));
  const signature = createHmac('sha512', configValues.SAFEPAY_WEBHOOK_SECRET)
    .update(JSON.stringify(payload))
    .digest('hex');
  return { rawBody, signature };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SafepayService', () => {
  it('creates a hosted checkout using the server-calculated amount', async () => {
    const { order, orders, service } = makeService();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(
        JSON.stringify({ data: { tracker: { token: 'track-generated' } }, status: { errors: [] } }),
        { status: 201, headers: { 'content-type': 'application/json' } },
      ))
      .mockResolvedValueOnce(new Response(
        JSON.stringify({ data: 'short-lived-checkout-token' }),
        { status: 201, headers: { 'content-type': 'application/json' } },
      ));
    vi.stubGlobal('fetch', fetchMock);

    const checkoutUrl = await service.createCheckout(order.id, '1250.00');

    const [requestUrl, requestInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(requestUrl).toBe('https://sandbox.api.getsafepay.com/order/payments/v3/');
    expect(JSON.parse(String(requestInit.body))).toEqual({
      merchant_api_key: configValues.SAFEPAY_API_KEY,
      intent: 'CYBERSOURCE',
      mode: 'payment',
      entry_mode: 'raw',
      currency: 'PKR',
      amount: 125000,
      metadata: { source: 'zevorah', order_id: order.id },
    });
    expect(new Headers(requestInit.headers).get('X-SFPY-MERCHANT-SECRET')).toBe(configValues.SAFEPAY_SECRET_KEY);
    expect(fetchMock.mock.calls[1]?.[0]).toBe('https://sandbox.api.getsafepay.com/client/passport/v1/token');
    expect(checkoutUrl).toContain('https://sandbox.api.getsafepay.com/checkout/pay?');
    const checkout = new URL(checkoutUrl);
    expect(checkout.searchParams.get('tracker')).toBe('track-generated');
    expect(checkout.searchParams.get('tbt')).toBe('short-lived-checkout-token');
    expect(checkout.searchParams.get('source')).toBe('hosted');
    expect(checkout.searchParams.get('order_id')).toBe(order.id);
    expect(checkoutUrl).not.toContain(configValues.SAFEPAY_API_KEY);
    expect(orders.save).toHaveBeenCalledWith(expect.objectContaining({
      safepayTracker: 'track-generated',
    }));
  });

  it('marks an order paid only after a signed matching payment event', async () => {
    const { dataSource, emailService, order, orders, service } = makeService({
      order: { email: 'customer@example.test' },
    });
    const { rawBody, signature } = signedWebhook({
      token: 'event-test',
      type: 'payment.succeeded',
      data: {
        amount: 125000,
        currency: 'PKR',
        metadata: { order_id: orderId },
        state: 'TRACKER_ENDED',
        tracker: 'track-test',
      },
    });

    const result = await service.handleWebhook(rawBody, signature);

    expect(result).toEqual({ received: true, duplicate: false });
    expect(order.paymentStatus).toBe('PAID');
    expect(orders.save).toHaveBeenCalledWith(order);
    expect(dataSource.transaction).toHaveBeenCalledOnce();
    expect(emailService.sendBrandedEmail).toHaveBeenCalledWith(
      'customer@example.test',
      expect.objectContaining({ title: `Payment confirmed for order ${order.orderNumber}` }),
    );
  });

  it('ignores a duplicate signed webhook event', async () => {
    const { manager, order, orders, service } = makeService({ insertedEvents: [] });
    const { rawBody, signature } = signedWebhook({
      token: 'event-test',
      type: 'payment.succeeded',
      data: {
        amount: 125000,
        currency: 'PKR',
        metadata: { order_id: orderId },
        state: 'TRACKER_ENDED',
        tracker: 'track-test',
      },
    });

    const result = await service.handleWebhook(rawBody, signature);

    expect(result).toEqual({ received: true, duplicate: true });
    expect(manager.getRepository).not.toHaveBeenCalled();
    expect(order.paymentStatus).toBe('PENDING');
    expect(orders.save).not.toHaveBeenCalled();
  });

  it('rejects invalid webhook signatures without changing an order', async () => {
    const { dataSource, order, orders, service } = makeService();
    const { rawBody } = signedWebhook({
      token: 'event-test',
      type: 'payment.succeeded',
      data: {
        amount: 125000,
        currency: 'PKR',
        metadata: { order_id: orderId },
        state: 'TRACKER_ENDED',
        tracker: 'track-test',
      },
    });

    await expect(service.handleWebhook(rawBody, '0'.repeat(128))).rejects.toThrow(
      'Safepay webhook signature is invalid',
    );
    expect(dataSource.transaction).not.toHaveBeenCalled();
    expect(order.paymentStatus).toBe('PENDING');
    expect(orders.save).not.toHaveBeenCalled();
  });

  it('restores reserved stock and coupon use when Safepay checkout is cancelled', async () => {
    const { coupon, emailService, order, orders, product, productRepository, service } = makeService({
      order: {
        email: 'customer@example.test',
        items: [{ productId: 'product-test', name: 'Scent', sku: 'SCENT', image: '', size: '', unitPrice: 1250, quantity: 2, lineTotal: 2500 }],
        couponCode: 'SAVE',
      },
    });

    const result = await service.handleCancel(orderId);

    expect(result.url).toContain('https://shop.example.test/checkout?payment=cancelled');
    expect(order).toMatchObject({
      paymentStatus: 'FAILED',
      status: 'CANCELLED',
      idempotencyKey: null,
      cancellationReason: 'Safepay checkout cancelled',
    });
    expect(product.stock).toBe(5);
    expect(coupon.usedCount).toBe(0);
    expect(productRepository.save).toHaveBeenCalledOnce();
    expect(orders.save).toHaveBeenCalledWith(order);
    expect(emailService.sendBrandedEmail).toHaveBeenCalledWith(
      'customer@example.test',
      expect.objectContaining({ title: `Payment not completed for order ${order.orderNumber}` }),
    );
  });

  it('returns to payment status when a cancellation redirect arrives after a verified payment', async () => {
    const { order, productRepository, service } = makeService({
      order: { paymentStatus: 'PAID' },
    });

    const result = await service.handleCancel(orderId);

    expect(result.url).toBe(`https://shop.example.test/payment/result?orderId=${orderId}`);
    expect(productRepository.findOne).not.toHaveBeenCalled();
  });
});
