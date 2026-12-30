import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'products' })
@Index('UQ_products_slug', ['slug'], { unique: true })
@Index('UQ_products_sku', ['sku'], { unique: true })
export class Product {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ length: 180 }) name: string;
  @Column({ length: 200 }) slug: string;
  @Column({ length: 80 }) sku: string;
  @Column({ length: 120, default: 'ZEVORAH' }) brand: string;
  @Column({ type: 'text', default: '' }) description: string;
  @Column({ length: 100, default: 'Perfumes' }) category: string;
  @Column({ type: 'numeric', precision: 10, scale: 2 }) price: string;
  @Column({ name: 'sale_price', type: 'numeric', precision: 10, scale: 2, nullable: true }) salePrice: string | null;
  @Column({ type: 'integer', default: 0 }) stock: number;
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" }) images: string[];
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" }) sizes: string[];
  @Column({ name: 'fragrance_family', length: 100, default: '' }) fragranceFamily: string;
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" }) notes: string[];
  @Column({ name: 'top_notes', type: 'jsonb', default: () => "'[]'::jsonb" }) topNotes: string[];
  @Column({ name: 'middle_notes', type: 'jsonb', default: () => "'[]'::jsonb" }) middleNotes: string[];
  @Column({ name: 'base_notes', type: 'jsonb', default: () => "'[]'::jsonb" }) baseNotes: string[];
  @Column({ type: 'varchar', length: 80, default: '' }) classification: string;
  @Column({ name: 'low_stock_threshold', type: 'integer', default: 5 }) lowStockThreshold: number;
  @Column({ type: 'boolean', default: true }) active: boolean;
  @Column({ type: 'boolean', default: false }) featured: boolean;
  @Column({ name: 'best_seller', type: 'boolean', default: false }) bestSeller: boolean;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt: Date;
}
