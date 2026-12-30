import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
import { Order } from './order.entity.js';
import { Product } from './product.entity.js';
import { EmailService } from '../email/email.service.js';
import {
  Category, ContactMessage, Coupon, InventoryHistory, NewsletterSubscriber,
  Review, WebsiteSetting,
} from './platform.entity.js';

@Injectable()
export class StoreOperationsService {
  private readonly logger = new Logger(StoreOperationsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly emailService: EmailService,
    private readonly configService: ConfigService,
    @InjectRepository(Product) private readonly products: Repository<Product>,
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(Category) private readonly categoriesRepository: Repository<Category>,
    @InjectRepository(Coupon) private readonly couponsRepository: Repository<Coupon>,
    @InjectRepository(Review) private readonly reviewsRepository: Repository<Review>,
    @InjectRepository(NewsletterSubscriber) private readonly subscribersRepository: Repository<NewsletterSubscriber>,
    @InjectRepository(ContactMessage) private readonly messagesRepository: Repository<ContactMessage>,
    @InjectRepository(WebsiteSetting) private readonly settingsRepository: Repository<WebsiteSetting>,
    @InjectRepository(InventoryHistory) private readonly inventoryRepository: Repository<InventoryHistory>,
  ) {}

  categories(includeInactive = false) {
    return this.categoriesRepository.find({
      where: includeInactive ? {} : { active: true },
      order: { name: 'ASC' },
    });
  }

  async saveCategory(input: Record<string, unknown>, id?: string) {
    const category = id
      ? await this.categoriesRepository.findOneBy({ id })
      : this.categoriesRepository.create();
    if (!category) throw new NotFoundException('Category not found');
    if (input.name !== undefined) category.name = String(input.name).trim();
    if (input.slug !== undefined) category.slug = String(input.slug).trim().toLowerCase();
    else if (!category.slug && category.name) category.slug = this.slug(category.name);
    if (input.description !== undefined) category.description = String(input.description);
    if (input.imageUrl !== undefined) category.imageUrl = input.imageUrl ? String(input.imageUrl) : null;
    if (input.active !== undefined) category.active = Boolean(input.active);
    if (!category.name || !category.slug) throw new BadRequestException('Category name is required');
    return this.categoriesRepository.save(category);
  }

  async archiveCategory(id: string) {
    const category = await this.categoriesRepository.findOneBy({ id });
    if (!category) throw new NotFoundException('Category not found');
    category.active = false;
    return this.categoriesRepository.save(category);
  }

  async subscribe(input: { email: string; consent: boolean }) {
    const email = input.email?.trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || input.consent !== true) {
      throw new BadRequestException('A valid email and explicit consent are required');
    }
    const previous = await this.subscribersRepository.findOneBy({ email });
    if (previous) {
      previous.consent = true;
      previous.unsubscribedAt = null;
      await this.subscribersRepository.save(previous);
      await this.sendOptionalEmail(email, 'ZEVORAH newsletter subscription', [
        'Your subscription is active. You may unsubscribe at any time from the email preferences page.',
      ]);
      return { message: 'Subscription confirmed' };
    }
    await this.subscribersRepository.save(this.subscribersRepository.create({ email, consent: true }));
    await this.sendOptionalEmail(email, 'Welcome to the ZEVORAH journal', [
      'Your email subscription has been confirmed.',
      'You may unsubscribe at any time from the email preferences page.',
    ]);
    return { message: 'Subscription confirmed' };
  }

  async unsubscribe(inputEmail: string) {
    const email = inputEmail?.trim().toLowerCase();
    if (!email) throw new BadRequestException('Email is required');
    const subscriber = await this.subscribersRepository.findOneBy({ email });
    if (subscriber) {
      subscriber.consent = false;
      subscriber.unsubscribedAt = new Date();
      await this.subscribersRepository.save(subscriber);
    }
    return { message: 'If subscribed, this address has been unsubscribed' };
  }

  async createMessage(input: Record<string, unknown>) {
    const customerName = String(input.customerName ?? '').trim();
    const email = String(input.email ?? '').trim().toLowerCase();
    const subject = String(input.subject ?? '').trim();
    const message = String(input.message ?? '').trim();
    if (!customerName || !subject || message.length < 10 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException('Please provide a name, valid email, subject and message');
    }
    const saved = await this.messagesRepository.save(this.messagesRepository.create({ customerName, email, subject, message }));
    const notificationEmail = this.configService.get<string>('CONTACT_NOTIFICATION_EMAIL')?.trim();
    if (notificationEmail) {
      await this.sendOptionalEmail(notificationEmail, 'New ZEVORAH contact message', [
        `From ${customerName} (${email})`,
        `Subject: ${subject}`,
        message,
      ]);
    }
    return saved;
  }

  async publicReviews(productId: string) {
    return this.reviewsRepository.find({ where: { productId, status: 'APPROVED' }, order: { createdAt: 'DESC' } });
  }

  featuredReviews() {
    return this.reviewsRepository.find({
      where: { status: 'APPROVED' },
      order: { createdAt: 'DESC' },
      take: 6,
    });
  }

  async createReview(input: Record<string, unknown>) {
    const productId = String(input.productId ?? '');
    const customerName = String(input.customerName ?? '').trim();
    const rating = Number(input.rating);
    const comment = String(input.comment ?? '').trim();
    const orderNumber = String(input.orderNumber ?? '').trim();
    const phone = String(input.phone ?? '').trim();
    if (!productId || !customerName || !orderNumber || !phone || !Number.isInteger(rating) || rating < 1 || rating > 5 || comment.length < 10 || comment.length > 2000) {
      throw new BadRequestException('Review requires a product, name, order number, phone, 1–5 rating and a 10–2000 character comment');
    }
    if (!(await this.products.exists({ where: { id: productId, active: true } }))) {
      throw new NotFoundException('Product not found');
    }
    const order = await this.dataSource.getRepository(Order).findOneBy({ orderNumber, phone });
    if (!order || order.status !== 'DELIVERED' || !order.items.some((item) => item.productId === productId)) {
      throw new BadRequestException('A delivered purchase of this product is required to submit a review');
    }
    if (await this.reviewsRepository.exists({ where: { productId, orderId: order.id } })) {
      throw new ConflictException('This purchase has already been reviewed');
    }
    return this.reviewsRepository.save(this.reviewsRepository.create({
      productId, orderId: order.id, verifiedPurchase: true, customerName, rating, comment,
    }));
  }

  reviews() { return this.reviewsRepository.find({ order: { createdAt: 'DESC' } }); }

  async setReviewStatus(id: string, status: string) {
    if (!['APPROVED', 'REJECTED', 'PENDING'].includes(status)) throw new BadRequestException('Invalid review status');
    const review = await this.reviewsRepository.findOneBy({ id });
    if (!review) throw new NotFoundException('Review not found');
    review.status = status as Review['status'];
    return this.reviewsRepository.save(review);
  }

  async deleteReview(id: string) {
    const result = await this.reviewsRepository.delete(id);
    if (!result.affected) throw new NotFoundException('Review not found');
    return { message: 'Review removed' };
  }

  subscribers() { return this.subscribersRepository.find({ where: { unsubscribedAt: IsNull(), consent: true }, order: { createdAt: 'DESC' } }); }

  async deleteSubscriber(id: string) {
    const result = await this.subscribersRepository.delete(id);
    if (!result.affected) throw new NotFoundException('Subscriber not found');
    return { message: 'Subscriber removed' };
  }

  messages() { return this.messagesRepository.find({ order: { createdAt: 'DESC' } }); }

  async setMessageRead(id: string, read: boolean) {
    const message = await this.messagesRepository.findOneBy({ id });
    if (!message) throw new NotFoundException('Message not found');
    message.read = Boolean(read);
    return this.messagesRepository.save(message);
  }

  async deleteMessage(id: string) {
    const result = await this.messagesRepository.delete(id);
    if (!result.affected) throw new NotFoundException('Message not found');
    return { message: 'Message removed' };
  }

  async saveCoupon(input: Record<string, unknown>, id?: string) {
    const coupon = id
      ? await this.couponsRepository.findOneBy({ id })
      : this.couponsRepository.create();
    if (!coupon) throw new NotFoundException('Coupon not found');
    if (input.code !== undefined) coupon.code = String(input.code).trim().toUpperCase();
    if (input.discountType !== undefined) {
      if (!['PERCENT', 'FIXED'].includes(String(input.discountType))) throw new BadRequestException('Discount type must be PERCENT or FIXED');
      coupon.discountType = input.discountType as Coupon['discountType'];
    }
    if (input.discountValue !== undefined) coupon.discountValue = this.money(input.discountValue);
    if (input.minimumOrder !== undefined) coupon.minimumOrder = this.money(input.minimumOrder);
    if (input.usageLimit !== undefined) coupon.usageLimit = input.usageLimit === null ? null : Number(input.usageLimit);
    if (input.expiresAt !== undefined) coupon.expiresAt = input.expiresAt ? new Date(String(input.expiresAt)) : null;
    if (input.active !== undefined) coupon.active = Boolean(input.active);
    if (!coupon.code || !coupon.discountType || !Number(coupon.discountValue) || Number(coupon.discountValue) <= 0) {
      throw new BadRequestException('Coupon code and positive discount value are required');
    }
    if (coupon.discountType === 'PERCENT' && Number(coupon.discountValue) > 100) throw new BadRequestException('Percentage discount cannot exceed 100');
    if (coupon.usageLimit !== null && coupon.usageLimit !== undefined && (!Number.isInteger(coupon.usageLimit) || coupon.usageLimit < coupon.usedCount)) {
      throw new BadRequestException('Usage limit must be at least the number already used');
    }
    return this.couponsRepository.save(coupon);
  }

  coupons() { return this.couponsRepository.find({ order: { createdAt: 'DESC' } }); }

  async deleteCoupon(id: string) {
    const result = await this.couponsRepository.delete(id);
    if (!result.affected) throw new NotFoundException('Coupon not found');
    return { message: 'Coupon removed' };
  }

  async validateCoupon(code: string, subtotal: number) {
    if (!Number.isFinite(subtotal) || subtotal < 0) throw new BadRequestException('Invalid subtotal');
    const coupon = await this.couponsRepository.findOneBy({ code: code?.trim().toUpperCase(), active: true });
    if (!coupon || (coupon.expiresAt && coupon.expiresAt <= new Date()) ||
      (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) ||
      subtotal < Number(coupon.minimumOrder)) {
      throw new BadRequestException('Coupon is invalid, expired, exhausted or below the minimum order');
    }
    const discount = coupon.discountType === 'PERCENT'
      ? subtotal * Number(coupon.discountValue) / 100
      : Number(coupon.discountValue);
    return { code: coupon.code, discount: Number(Math.min(discount, subtotal).toFixed(2)) };
  }

  async adjustInventory(input: Record<string, unknown>) {
    const productId = String(input.productId ?? '');
    const quantityChange = Number(input.quantityChange);
    const reason = String(input.reason ?? '').trim();
    if (!productId || !Number.isInteger(quantityChange) || quantityChange === 0 || !reason) {
      throw new BadRequestException('Product, non-zero whole quantity adjustment and reason are required');
    }
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(Product);
      const product = await repo.findOne({ where: { id: productId }, lock: { mode: 'pessimistic_write' } });
      if (!product) throw new NotFoundException('Product not found');
      if (product.stock + quantityChange < 0) throw new BadRequestException('Adjustment would make stock negative');
      product.stock += quantityChange;
      await repo.save(product);
      return manager.getRepository(InventoryHistory).save({
        productId, quantityChange, stockAfter: product.stock, reason,
      });
    });
  }

  async inventory() {
    const products = await this.products.find({ order: { stock: 'ASC', name: 'ASC' } });
    return {
      items: products,
      lowStock: products.filter((p) => p.active && p.stock > 0 && p.stock <= p.lowStockThreshold),
      outOfStock: products.filter((p) => p.active && p.stock === 0),
    };
  }

  inventoryHistory() { return this.inventoryRepository.find({ order: { createdAt: 'DESC' }, take: 200 }); }

  async customers(search?: string) {
    const qb = this.orders.createQueryBuilder('o')
      .select('o.phone', 'phone')
      .addSelect('MAX(o.customer_name)', 'name')
      .addSelect('MAX(o.email)', 'email')
      .addSelect('MAX(o.city)', 'city')
      .addSelect('COUNT(*)', 'orderCount')
      .addSelect('SUM(o.total)', 'purchaseValue')
      .addSelect('MAX(o.created_at)', 'lastOrderAt')
      .groupBy('o.phone')
      .orderBy('MAX(o.created_at)', 'DESC');
    if (search?.trim()) qb.having('LOWER(o.phone) LIKE LOWER(:s) OR LOWER(MAX(o.customer_name)) LIKE LOWER(:s)', { s: `%${search.trim()}%` });
    return qb.getRawMany();
  }

  async saveSettings(input: Record<string, unknown>) {
    const allowed = ['announcement', 'hero', 'about', 'contact', 'faqs', 'socialLinks', 'featuredProductIds', 'banners', 'policies', 'shipping'];
    const saved = [];
    for (const key of allowed) {
      if (input[key] === undefined) continue;
      const value = key === 'shipping'
        ? this.shippingSettings(input[key])
        : input[key] as Record<string, unknown>;
      const repo = this.settingsRepository;
      const existing = await repo.findOneBy({ key });
      saved.push(await repo.save(existing ? { ...existing, value } : repo.create({ key, value })));
    }
    if (!saved.length) throw new BadRequestException('No supported website settings were supplied');
    return saved;
  }

  private shippingSettings(value: unknown): Record<string, unknown> {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new BadRequestException('Shipping settings must be an object');
    }
    const settings = value as Record<string, unknown>;
    const fee = Number(settings.fee);
    const thresholdValue = settings.freeShippingThreshold;
    const threshold = thresholdValue == null || thresholdValue === ''
      ? null
      : Number(thresholdValue);
    if (!Number.isFinite(fee) || fee < 0 || fee > 99_999_999.99) {
      throw new BadRequestException('Shipping fee must be between 0 and 99,999,999.99');
    }
    if (threshold !== null && (!Number.isFinite(threshold) || threshold < 0 || threshold > 99_999_999.99)) {
      throw new BadRequestException('Free shipping threshold must be between 0 and 99,999,999.99');
    }
    return {
      fee: Number(fee.toFixed(2)),
      freeShippingThreshold: threshold === null ? null : Number(threshold.toFixed(2)),
    };
  }

  async settings() {
    const rows = await this.settingsRepository.find();
    return Object.fromEntries(rows.map(({ key, value }) => [key, value]));
  }

  async analytics(period = 'month') {
    const days = period === 'year' ? 365 : period === 'week' ? 7 : period === 'day' ? 1 : 30;
    const since = new Date(Date.now() - days * 86_400_000);
    const sales = await this.orders.createQueryBuilder('o')
      .select("date_trunc('day', o.created_at)", 'date')
      .addSelect('COUNT(*)', 'orders')
      .addSelect("COALESCE(SUM(CASE WHEN o.status <> 'CANCELLED' THEN o.total ELSE 0 END), 0)", 'sales')
      .where('o.created_at >= :since', { since })
      .groupBy("date_trunc('day', o.created_at)")
      .orderBy("date_trunc('day', o.created_at)", 'ASC')
      .getRawMany();
    const statuses = await this.orders.createQueryBuilder('o')
      .select('o.status', 'status').addSelect('COUNT(*)', 'count').groupBy('o.status').getRawMany();
    const products = await this.products.createQueryBuilder('p')
      .select(['p.id', 'p.name', 'p.stock', 'p.lowStockThreshold'])
      .where('p.active = true').orderBy('p.stock', 'ASC').take(10).getMany();
    const [orderCount, customerCount] = await Promise.all([
      this.orders.count(),
      this.orders.createQueryBuilder('o').select('COUNT(DISTINCT o.phone)', 'count').getRawOne(),
    ]);
    return {
      sales,
      statuses,
      totalOrders: orderCount,
      uniqueCustomers: Number(customerCount?.count ?? 0),
      lowStock: products.filter((product) => product.stock <= product.lowStockThreshold),
      period,
    };
  }

  async salesReport() {
    return this.orders.createQueryBuilder('o')
      .select("date_trunc('day', o.created_at)", 'date')
      .addSelect('COUNT(*)', 'orders')
      .addSelect('SUM(o.subtotal)', 'subtotal')
      .addSelect('SUM(o.shipping_fee)', 'shipping')
      .addSelect('SUM(o.discount)', 'discount')
      .addSelect('SUM(o.total)', 'total')
      .where("o.status <> 'CANCELLED'")
      .groupBy("date_trunc('day', o.created_at)")
      .orderBy("date_trunc('day', o.created_at)", 'DESC')
      .take(365)
      .getRawMany();
  }

  private money(value: unknown): string {
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount < 0 || amount > 99_999_999) throw new BadRequestException('Invalid amount');
    return amount.toFixed(2);
  }

  private slug(value: string) {
    return value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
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
      this.logger.error(`Store notification email failed: ${message}`);
    }
  }
}
