import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export type OrderStatus = 'PENDING' | 'CONFIRMED' | 'PROCESSING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED' | 'RETURNED';

@Entity({ name: 'orders' })
@Index('UQ_orders_number', ['orderNumber'], { unique: true })
export class Order {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'order_number', length: 32 }) orderNumber: string;
  @Column({ name: 'tracking_token_hash', length: 64, select: false }) trackingTokenHash: string;
  @Column({ name: 'customer_name', length: 160 }) customerName: string;
  @Column({ length: 30 }) phone: string;
  @Column({ type: 'varchar', length: 254, nullable: true }) email: string | null;
  @Column({ length: 100 }) city: string;
  @Column({ type: 'text' }) address: string;
  @Column({ name: 'postal_code', type: 'varchar', length: 20, nullable: true }) postalCode: string | null;
  @Column({ name: 'customer_notes', type: 'text', nullable: true }) customerNotes: string | null;
  @Column({ type: 'jsonb' }) items: Array<{ productId: string; name: string; sku: string; image: string; size: string; unitPrice: number; quantity: number; lineTotal: number }>;
  @Column({ type: 'numeric', precision: 10, scale: 2 }) subtotal: string;
  @Column({ name: 'shipping_fee', type: 'numeric', precision: 10, scale: 2 }) shippingFee: string;
  @Column({ type: 'numeric', precision: 10, scale: 2, default: 0 }) discount: string;
  @Column({ type: 'numeric', precision: 10, scale: 2 }) total: string;
  @Column({ name: 'payment_method', length: 20, default: 'COD' }) paymentMethod: string;
  @Column({ name: 'payment_status', type: 'varchar', length: 20, default: 'PENDING' }) paymentStatus: string;
  @Column({ name: 'safepay_tracker', type: 'varchar', length: 120, nullable: true }) safepayTracker: string | null;
  @Column({ name: 'coupon_code', type: 'varchar', length: 40, nullable: true }) couponCode: string | null;
  @Column({ name: 'idempotency_key', type: 'varchar', length: 80, nullable: true }) idempotencyKey: string | null;
  @Column({ type: 'varchar', length: 30, default: 'PENDING' }) status: OrderStatus;
  @Column({ name: 'cancellation_reason', type: 'text', nullable: true }) cancellationReason: string | null;
  @Column({ name: 'stock_restored_at', type: 'timestamptz', nullable: true }) stockRestoredAt: Date | null;
  @Column({ name: 'internal_notes', type: 'text', nullable: true }) internalNotes: string | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt: Date;
}
