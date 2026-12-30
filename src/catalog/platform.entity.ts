import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity({ name: 'categories' })
@Index('UQ_categories_slug', ['slug'], { unique: true })
export class Category {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ length: 100 }) name: string;
  @Column({ length: 120 }) slug: string;
  @Column({ type: 'text', default: '' }) description: string;
  @Column({ name: 'image_url', type: 'text', nullable: true }) imageUrl: string | null;
  @Column({ type: 'boolean', default: true }) active: boolean;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt: Date;
}

@Entity({ name: 'coupons' })
@Index('UQ_coupons_code', ['code'], { unique: true })
export class Coupon {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ length: 40 }) code: string;
  @Column({ name: 'discount_type', length: 12 }) discountType: 'PERCENT' | 'FIXED';
  @Column({ name: 'discount_value', type: 'numeric', precision: 10, scale: 2 }) discountValue: string;
  @Column({ name: 'minimum_order', type: 'numeric', precision: 10, scale: 2, default: 0 }) minimumOrder: string;
  @Column({ name: 'usage_limit', type: 'integer', nullable: true }) usageLimit: number | null;
  @Column({ name: 'used_count', type: 'integer', default: 0 }) usedCount: number;
  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true }) expiresAt: Date | null;
  @Column({ type: 'boolean', default: true }) active: boolean;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
}

@Entity({ name: 'reviews' })
@Index('UQ_reviews_product_order', ['productId', 'orderId'], { unique: true })
export class Review {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'product_id', type: 'uuid' }) productId: string;
  @Column({ name: 'order_id', type: 'uuid', nullable: true }) orderId: string | null;
  @Column({ name: 'verified_purchase', type: 'boolean', default: false }) verifiedPurchase: boolean;
  @Column({ name: 'customer_name', length: 120 }) customerName: string;
  @Column({ type: 'smallint' }) rating: number;
  @Column({ type: 'text' }) comment: string;
  @Column({ length: 30, default: 'PENDING' }) status: 'PENDING' | 'APPROVED' | 'REJECTED';
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
}

@Entity({ name: 'newsletter_subscribers' })
@Index('UQ_newsletter_email_lower', ['email'], { unique: true })
export class NewsletterSubscriber {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ length: 254 }) email: string;
  @Column({ type: 'boolean', default: true }) consent: boolean;
  @Column({ name: 'unsubscribed_at', type: 'timestamptz', nullable: true }) unsubscribedAt: Date | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
}

@Entity({ name: 'contact_messages' })
export class ContactMessage {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'customer_name', length: 120 }) customerName: string;
  @Column({ length: 254 }) email: string;
  @Column({ length: 180 }) subject: string;
  @Column({ type: 'text' }) message: string;
  @Column({ type: 'boolean', default: false }) read: boolean;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
}

@Entity({ name: 'website_settings' })
export class WebsiteSetting {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ length: 100, unique: true }) key: string;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) value: Record<string, unknown>;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt: Date;
}

@Entity({ name: 'inventory_history' })
export class InventoryHistory {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'product_id', type: 'uuid' }) productId: string;
  @Column({ name: 'quantity_change', type: 'integer' }) quantityChange: number;
  @Column({ name: 'stock_after', type: 'integer' }) stockAfter: number;
  @Column({ type: 'text' }) reason: string;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
}

@Entity({ name: 'order_status_history' })
export class OrderStatusHistory {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'order_id', type: 'uuid' }) orderId: string;
  @Column({ name: 'from_status', type: 'varchar', length: 30, nullable: true }) fromStatus: string | null;
  @Column({ name: 'to_status', length: 30 }) toStatus: string;
  @Column({ type: 'text', nullable: true }) note: string | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
}
