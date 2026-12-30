import { Injectable, BadRequestException, ConflictException, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomUUID } from 'node:crypto';
import { Brackets, DataSource, Repository } from 'typeorm';
import { Product } from './product.entity.js';
import { Order, OrderStatus } from './order.entity.js';
import { Coupon, InventoryHistory, OrderStatusHistory, WebsiteSetting } from './platform.entity.js';
import { EmailService } from '../email/email.service.js';
import { SafepayService } from '../payments/safepay.service.js';

@Injectable()
export class CatalogService {
  private readonly logger = new Logger(CatalogService.name);

  constructor(
    @InjectRepository(Product) private readonly products: Repository<Product>,
    @InjectRepository(Order) private readonly orderRepository: Repository<Order>,
    @InjectRepository(Coupon) private readonly coupons: Repository<Coupon>,
    private readonly dataSource: DataSource,
    private readonly emailService: EmailService,
    private readonly configService: ConfigService,
    private readonly safepayService: SafepayService,
  ) {}

  async list(query: Record<string, string> = {}) {
    if (query.search && query.search.length > 200) throw new BadRequestException('Search text is too long');
    const minPrice = query.minPrice === undefined ? undefined : Number(query.minPrice);
    const maxPrice = query.maxPrice === undefined ? undefined : Number(query.maxPrice);
    if (minPrice !== undefined && (!Number.isFinite(minPrice) || minPrice < 0)) throw new BadRequestException('Invalid minimum price');
    if (maxPrice !== undefined && (!Number.isFinite(maxPrice) || maxPrice < 0)) throw new BadRequestException('Invalid maximum price');
    if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) throw new BadRequestException('Minimum price cannot exceed maximum price');
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(query.limit) || 12));
    const qb = this.products.createQueryBuilder('p').where('1=1');
    if (query.includeInactive !== 'true') qb.andWhere('p.active = true');
    if (query.featured === 'true') qb.andWhere('p.featured = true');
    if (query.bestSeller === 'true') qb.andWhere('p.bestSeller = true');
    if (query.category) qb.andWhere('LOWER(p.category) = LOWER(:category)', { category: query.category });
    if (query.family) qb.andWhere('LOWER(p.fragranceFamily) = LOWER(:family)', { family: query.family });
    if (query.classification) qb.andWhere('LOWER(p.classification) = LOWER(:classification)', { classification: query.classification });
    if (query.inStock === 'true') qb.andWhere('p.stock > 0');
    if (query.inStock === 'false') qb.andWhere('p.stock = 0');
    if (query.search) qb.andWhere(new Brackets((w) => w
      .where('LOWER(p.name) LIKE LOWER(:term)', { term: `%${query.search}%` })
      .orWhere('LOWER(p.description) LIKE LOWER(:term)', { term: `%${query.search}%` })));
    if (minPrice !== undefined) qb.andWhere('COALESCE(p.salePrice, p.price) >= :minPrice', { minPrice });
    if (maxPrice !== undefined) qb.andWhere('COALESCE(p.salePrice, p.price) <= :maxPrice', { maxPrice });
    if (query.size) qb.andWhere('EXISTS (SELECT 1 FROM jsonb_array_elements_text(p.sizes) AS size(value) WHERE size.value = :size)', { size: query.size });

    switch (query.sort) {
      case 'oldest': qb.orderBy('p.createdAt', 'ASC'); break;
      case 'priceAsc': qb.orderBy('COALESCE(p.salePrice, p.price)', 'ASC'); break;
      case 'priceDesc': qb.orderBy('COALESCE(p.salePrice, p.price)', 'DESC'); break;
      case 'popular': qb.addOrderBy('p.bestSeller', 'DESC').addOrderBy('p.createdAt', 'DESC'); break;
      default: qb.orderBy('p.createdAt', 'DESC');
    }

    const [items, total] = await qb.skip((page - 1) * limit).take(limit).getManyAndCount();
    return { items, meta: { page, limit, total, pages: Math.ceil(total / limit) } };
  }

  async search(q?: string) {
    if (!q?.trim()) return { items: [] };
    return this.list({ search: q.trim(), limit: '20' });
  }

  async bySlug(slug: string) {
    const product = await this.products.findOne({ where: { slug, active: true } });
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }

  async productById(id: string) {
    const product = await this.products.findOneBy({ id });
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }

  async saveProduct(input: Record<string, unknown>, id?: string) {
    const product = id ? await this.products.findOneBy({ id }) : this.products.create();
    if (!product) throw new NotFoundException('Product not found');
    if (!id && (!input.name || !input.sku || input.price == null)) {
      throw new BadRequestException('Name, SKU and price are required');
    }
    const textFields = ['name', 'sku', 'brand', 'description', 'category', 'fragranceFamily', 'classification'] as const;
    for (const field of textFields) {
      if (input[field] !== undefined) {
        const value = String(input[field]).trim();
        if (field !== 'description' && !value) throw new BadRequestException(`${field} cannot be empty`);
        product[field] = value;
      }
    }
    for (const field of ['price', 'salePrice'] as const) {
      if (input[field] === undefined) continue;
      if (field === 'salePrice' && input[field] === null) {
        product.salePrice = null;
        continue;
      }
      const amount = Number(input[field]);
      if (!Number.isFinite(amount) || amount <= 0 || amount > 99_999_999.99) {
        throw new BadRequestException(`${field} must be a positive amount`);
      }
      product[field] = amount.toFixed(2);
    }
    for (const field of ['stock', 'lowStockThreshold'] as const) {
      if (input[field] === undefined) continue;
      const amount = Number(input[field]);
      if (!Number.isInteger(amount) || amount < 0 || amount > 2_000_000) {
        throw new BadRequestException(`${field} must be a non-negative whole number`);
      }
      product[field] = amount;
    }
    for (const field of ['images', 'sizes', 'notes', 'topNotes', 'middleNotes', 'baseNotes'] as const) {
      if (input[field] === undefined) continue;
      if (!Array.isArray(input[field]) || input[field].some((value) => typeof value !== 'string')) {
        throw new BadRequestException(`${field} must be an array of strings`);
      }
      const values = (input[field] as string[]).map((value) => value.trim()).filter(Boolean);
      if (values.length > 30) throw new BadRequestException(`${field} cannot contain more than 30 values`);
      if (field === 'images' && values.some((value) => !/^https?:\/\//i.test(value))) {
        throw new BadRequestException('Product images must use HTTP or HTTPS URLs');
      }
      product[field] = values;
    }
    for (const field of ['active', 'featured', 'bestSeller'] as const) {
      if (input[field] !== undefined) {
        if (typeof input[field] !== 'boolean') throw new BadRequestException(`${field} must be a boolean`);
        product[field] = input[field];
      }
    }
    if (input.slug !== undefined) product.slug = String(input.slug).trim().toLowerCase();
    else if (!product.slug && product.name) product.slug = product.name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    if (!product.name || !product.sku || !product.slug || !product.price) {
      throw new BadRequestException('Name, SKU, slug and price are required');
    }
    if (product.name.length > 180 || product.sku.length > 80 || product.slug.length > 200) {
      throw new BadRequestException('Product name, SKU or slug is too long');
    }
    if (product.salePrice !== null && Number(product.salePrice) >= Number(product.price)) {
      throw new BadRequestException('Sale price must be lower than the regular price');
    }
    return this.products.save(product);
  }

  async archiveProduct(id: string) {
    const product = await this.products.findOneBy({ id });
    if (!product) throw new NotFoundException('Product not found');
    product.active = false;
    return this.products.save(product);
  }

  async createOrder(input: Record<string, unknown>) {
    const requestedPaymentMethod = input.paymentMethod ?? 'COD';
    if (requestedPaymentMethod !== 'COD' && requestedPaymentMethod !== 'SAFEPAY') {
      throw new BadRequestException('Payment method must be COD or SAFEPAY');
    }
    const paymentMethod = requestedPaymentMethod;
    const required = ['customerName', 'phone', 'city', 'address', 'items'];
    if (required.some((key) => input[key] == null || input[key] === '')) {
      throw new BadRequestException('Customer details and items are required');
    }
    const customerName = String(input.customerName).trim();
    const phone = String(input.phone).trim();
    const city = String(input.city).trim();
    const address = String(input.address).trim();
    const email = input.email ? String(input.email).trim().toLowerCase() : null;
    if (!customerName || customerName.length > 160 || !/^[+0-9() .-]{7,30}$/.test(phone) ||
      !city || city.length > 100 || !address || address.length > 2000 ||
      (email !== null && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))) {
      throw new BadRequestException('Customer contact and delivery details are invalid');
    }
    const rawItems = input.items;
    if (!Array.isArray(rawItems) || rawItems.length === 0) throw new BadRequestException('Cart is empty');

    if (rawItems.length > 50) throw new BadRequestException('Cart contains too many items');
    const idempotencyKey = input.idempotencyKey ? String(input.idempotencyKey).slice(0, 80) : null;
    if (idempotencyKey) {
      const previous = await this.orderRepository.findOneBy({ idempotencyKey });
      if (previous) throw new ConflictException('This checkout was already submitted');
    }

    const result = await this.dataSource.transaction(async (manager) => {
      const items: Order['items'] = [];
      let subtotal = 0;
      for (const raw of rawItems) {
        const line = raw as Record<string, unknown>;
        const productId = String(line.productId ?? '');
        const quantity = Number(line.quantity);
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 25) throw new BadRequestException('Quantity must be between 1 and 25');
        const product = productId ? await manager.getRepository(Product).findOne({
          where: { id: productId, active: true },
          lock: { mode: 'pessimistic_write' },
        }) : null;
        if (!product) throw new BadRequestException('A product in your cart is unavailable');
        if (product.stock < quantity) throw new BadRequestException(`Insufficient stock for ${product.name}`);
        const size = String(line.size ?? product.sizes?.[0] ?? '');
        if (product.sizes.length && !product.sizes.includes(size)) throw new BadRequestException(`Selected size is unavailable for ${product.name}`);
        const unitPrice = Number(product.salePrice ?? product.price);
        const lineTotal = Number((unitPrice * quantity).toFixed(2));
        subtotal = Number((subtotal + lineTotal).toFixed(2));
        if (subtotal > 99_999_999.99) throw new BadRequestException('Order total exceeds the supported amount');
        items.push({ productId: product.id, name: product.name, sku: product.sku, image: product.images?.[0] ?? '', size, unitPrice, quantity, lineTotal });
        product.stock -= quantity;
        await manager.getRepository(Product).save(product);
        await manager.getRepository(InventoryHistory).save({
          productId: product.id, quantityChange: -quantity, stockAfter: product.stock,
          reason: paymentMethod === 'COD' ? 'COD order' : 'Safepay order pending',
        });
      }

      let discount = 0;
      let couponCode: string | null = null;
      if (input.couponCode) {
        couponCode = String(input.couponCode).trim().toUpperCase();
        const coupon = await manager.getRepository(Coupon).findOne({
          where: { code: couponCode, active: true },
          lock: { mode: 'pessimistic_write' },
        });
        if (!coupon || (coupon.expiresAt && coupon.expiresAt <= new Date()) ||
          (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) ||
          subtotal < Number(coupon.minimumOrder)) {
          throw new BadRequestException('Coupon is invalid, expired, exhausted or below the minimum order');
        }
        discount = coupon.discountType === 'PERCENT'
          ? Number((subtotal * Number(coupon.discountValue) / 100).toFixed(2))
          : Number(coupon.discountValue);
        discount = Math.min(discount, subtotal);
        coupon.usedCount += 1;
        await manager.getRepository(Coupon).save(coupon);
      }

      const shippingPolicy = await manager.getRepository(WebsiteSetting).findOneBy({ key: 'shipping' });
      const shippingConfig = shippingPolicy?.value as { fee?: unknown; freeShippingThreshold?: unknown } | undefined;
      if (!shippingConfig || !Number.isFinite(Number(shippingConfig.fee)) || Number(shippingConfig.fee) < 0) {
        throw new ServiceUnavailableException('Shipping fees must be configured by the store before checkout');
      }
      const freeThreshold = shippingConfig.freeShippingThreshold == null || shippingConfig.freeShippingThreshold === ''
        ? null
        : Number(shippingConfig.freeShippingThreshold);
      if (Number(shippingConfig.fee) > 99_999_999.99 ||
        (freeThreshold !== null && (!Number.isFinite(freeThreshold) || freeThreshold < 0 || freeThreshold > 99_999_999.99))) {
        throw new ServiceUnavailableException('The store shipping policy is invalid');
      }
      const configuredShippingFee = freeThreshold !== null && subtotal >= freeThreshold
        ? 0
        : Number(Number(shippingConfig.fee).toFixed(2));
      const total = Number((subtotal + configuredShippingFee - discount).toFixed(2));
      const orderNumber = `ZV-${Date.now().toString().slice(-8)}-${randomUUID().slice(0, 4).toUpperCase()}`;
      const trackingToken = randomUUID();
      const order = manager.getRepository(Order).create({
        orderNumber,
        trackingTokenHash: createHash('sha256').update(trackingToken).digest('hex'),
        idempotencyKey,
        couponCode,
        customerName,
        phone,
        email,
        city,
        address,
        postalCode: input.postalCode ? String(input.postalCode).trim().slice(0, 20) : null,
        customerNotes: input.customerNotes ? String(input.customerNotes).trim().slice(0, 1000) : null,
        items,
        subtotal: subtotal.toFixed(2),
        shippingFee: configuredShippingFee.toFixed(2),
        discount: discount.toFixed(2),
        total: total.toFixed(2),
        paymentMethod,
        paymentStatus: 'PENDING',
        status: 'PENDING',
      });
      const saved = await manager.getRepository(Order).save(order);
      await manager.getRepository(OrderStatusHistory).save({
        orderId: saved.id, fromStatus: null, toStatus: 'PENDING', note: 'Order placed',
      });
      const { trackingTokenHash: _trackingTokenHash, ...publicOrder } = saved;
      return { order: publicOrder, trackingToken };
    });
    let checkoutUrl: string | undefined;
    if (paymentMethod === 'SAFEPAY') {
      try {
        checkoutUrl = await this.safepayService.createCheckout(
          result.order.id,
          result.order.total,
        );
      } catch (error) {
        await this.restoreFailedSafepayOrder(result.order.id);
        const reason = error instanceof Error ? error.message : 'unknown Safepay error';
        this.logger.error(`Safepay checkout initialization failed (${reason}); reserved inventory was restored`);
        if (error instanceof ServiceUnavailableException) throw error;
        throw new ServiceUnavailableException('Safepay checkout could not be started. Please try again.');
      }
    }
    const notification = `Order ${result.order.orderNumber} has been placed. Total: PKR ${result.order.total}.`;
    if (result.order.email) await this.sendOptionalEmail(result.order.email, 'Your ZEVORAH order is placed', [
      notification,
      `Tracking token: ${result.trackingToken}`,
      paymentMethod === 'COD'
        ? 'Payment method: Cash on Delivery.'
        : 'Payment method: Safepay. Payment is pending provider confirmation.',
    ]);
    const adminEmail = this.configService.get<string>('ORDER_NOTIFICATION_EMAIL')?.trim();
    if (adminEmail) await this.sendOptionalEmail(adminEmail, 'New ZEVORAH order', [
      notification,
      `Customer: ${result.order.customerName}; phone: ${result.order.phone}.`,
    ]);
    return checkoutUrl ? { ...result, checkoutUrl } : result;
  }

  async track(number: string, token: string) {
    if (!number || !token) throw new BadRequestException('Order number and tracking token are required');
    const order = await this.orderRepository.createQueryBuilder('order')
      .addSelect('order.trackingTokenHash')
      .where('order.orderNumber = :number', { number })
      .getOne();
    if (!order) throw new NotFoundException('Order not found');
    const hash = createHash('sha256').update(token).digest('hex');
    if (order.trackingTokenHash !== hash) throw new NotFoundException('Order not found');
    const history = await this.dataSource.getRepository(OrderStatusHistory)
      .find({ where: { orderId: order.id }, order: { createdAt: 'ASC' } });
    return {
      orderNumber: order.orderNumber,
      status: order.status,
      paymentStatus: order.paymentStatus,
      createdAt: order.createdAt,
      history,
    };
  }

  async dashboard() {
    const [productCount, orderCount, revenue, pending] = await Promise.all([
      this.products.count({ where: { active: true } }),
      this.orderRepository.count(),
      this.orderRepository.createQueryBuilder('o').select('COALESCE(SUM(o.total), 0)', 'total').where('o.status = :status', { status: 'DELIVERED' }).getRawOne(),
      this.orderRepository.count({ where: { status: 'PENDING' } }),
    ]);
    const recent = await this.orderRepository.find({ order: { createdAt: 'DESC' }, take: 8 });
    return { productCount, orderCount, deliveredRevenue: revenue?.total ?? '0', pendingOrders: pending, recentOrders: recent };
  }

  async listOrders(query: Record<string, string>) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(50, Number(query.limit) || 20);
    const qb = this.orderRepository.createQueryBuilder('o');
    if (query.status) qb.andWhere('o.status = :status', { status: query.status });
    if (query.paymentStatus) qb.andWhere('o.paymentStatus = :paymentStatus', { paymentStatus: query.paymentStatus });
    if (query.from) {
      const from = new Date(query.from);
      if (Number.isNaN(from.getTime())) throw new BadRequestException('Invalid from date');
      qb.andWhere('o.createdAt >= :from', { from });
    }
    if (query.to) {
      const to = new Date(query.to);
      if (Number.isNaN(to.getTime())) throw new BadRequestException('Invalid to date');
      qb.andWhere('o.createdAt < :to', { to: new Date(to.getTime() + 86_400_000) });
    }
    if (query.search) qb.andWhere(new Brackets((w) => w
      .where('LOWER(o.orderNumber) LIKE LOWER(:term)', { term: `%${query.search}%` })
      .orWhere('LOWER(o.customerName) LIKE LOWER(:term)', { term: `%${query.search}%` })
      .orWhere('LOWER(o.phone) LIKE LOWER(:term)', { term: `%${query.search}%` })));
    const [items, total] = await qb.orderBy('o.createdAt', 'DESC').skip((page - 1) * limit).take(limit).getManyAndCount();
    return { items, meta: { page, limit, total, pages: Math.ceil(total / limit) } };
  }

  async setStatus(id: string, status: OrderStatus, reason?: string) {
    const allowed: OrderStatus[] = ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED'];
    if (!allowed.includes(status)) throw new BadRequestException('Invalid order status');
    const updated = await this.dataSource.transaction(async (manager) => {
      const orders = manager.getRepository(Order);
      const order = await orders.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!order) throw new NotFoundException('Order not found');
      const previousStatus = order.status;
      if (previousStatus === status) return order;
      const transitions: Record<OrderStatus, OrderStatus[]> = {
        PENDING: ['CONFIRMED', 'CANCELLED'],
        CONFIRMED: ['PROCESSING', 'CANCELLED'],
        PROCESSING: ['SHIPPED', 'CANCELLED'],
        SHIPPED: ['DELIVERED', 'RETURNED'],
        DELIVERED: ['RETURNED'],
        CANCELLED: [],
        RETURNED: [],
      };
      if (!transitions[previousStatus].includes(status)) {
        throw new BadRequestException(`Cannot move an order from ${previousStatus} to ${status}`);
      }
      if (status === 'CANCELLED' && order.status !== 'CANCELLED' && !order.stockRestoredAt) {
        for (const item of order.items) {
          const product = await manager.getRepository(Product).findOne({
            where: { id: item.productId }, lock: { mode: 'pessimistic_write' },
          });
          if (product) {
            product.stock += item.quantity;
            await manager.getRepository(Product).save(product);
            await manager.getRepository(InventoryHistory).save({
              productId: product.id, quantityChange: item.quantity, stockAfter: product.stock,
              reason: `Cancelled order ${order.orderNumber}`,
            });
          }
        }
        order.stockRestoredAt = new Date();
        order.cancellationReason = reason ?? order.cancellationReason;
      }
      order.status = status;
      await orders.save(order);
      await manager.getRepository(OrderStatusHistory).save({
        orderId: order.id, fromStatus: previousStatus, toStatus: status, note: reason ?? null,
      });
      return order;
    });
    if (updated.email) await this.sendOptionalEmail(updated.email, `ZEVORAH order ${updated.orderNumber}: ${updated.status}`, [
      `Your order status is now ${updated.status}.`,
      `Order number: ${updated.orderNumber}.`,
    ]);
    return updated;
  }

  async updatePaymentStatus(id: string, status: string) {
    if (!['PENDING', 'PAID', 'FAILED', 'REFUNDED'].includes(status)) throw new BadRequestException('Invalid payment status');
    const order = await this.orderRepository.findOneBy({ id });
    if (!order) throw new NotFoundException('Order not found');
    if (order.paymentMethod === 'SAFEPAY') {
      throw new BadRequestException('Safepay payment status is controlled by verified provider webhooks');
    }
    order.paymentStatus = status;
    return this.orderRepository.save(order);
  }

  private async restoreFailedSafepayOrder(orderId: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const orders = manager.getRepository(Order);
      const order = await orders.findOne({
        where: { id: orderId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order || order.paymentStatus !== 'PENDING' || order.stockRestoredAt) return;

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
          reason: `Safepay checkout setup failed for ${order.orderNumber}`,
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
      order.stockRestoredAt = new Date();
      order.cancellationReason = 'Safepay checkout could not be initialized';
      order.idempotencyKey = null;
      await orders.save(order);
      await manager.getRepository(OrderStatusHistory).save({
        orderId: order.id,
        fromStatus: 'PENDING',
        toStatus: 'CANCELLED',
        note: order.cancellationReason,
      });
    });
  }

  async orderById(id: string) {
    const order = await this.orderRepository.findOneBy({ id });
    if (!order) throw new NotFoundException('Order not found');
    const history = await this.dataSource.getRepository(OrderStatusHistory)
      .find({ where: { orderId: id }, order: { createdAt: 'ASC' } });
    return { ...order, history };
  }

  private async sendOptionalEmail(to: string, title: string, paragraphs: string[]) {
    try {
      await this.emailService.sendBrandedEmail(to, {
        title,
        preheader: title,
        paragraphs,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown email error';
      this.logger.error(`Order email delivery failed: ${message}`);
    }
  }

  async setNotes(id: string, notes: string) {
    const order = await this.orderRepository.findOneBy({ id });
    if (!order) throw new NotFoundException('Order not found');
    order.internalNotes = notes;
    return this.orderRepository.save(order);
  }
}
