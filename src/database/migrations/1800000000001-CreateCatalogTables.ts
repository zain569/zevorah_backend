import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCatalogTables1800000000001 implements MigrationInterface {
  name = 'CreateCatalogTables1800000000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "products" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "name" varchar(180) NOT NULL,
        "slug" varchar(200) NOT NULL,
        "sku" varchar(80) NOT NULL,
        "description" text NOT NULL DEFAULT '',
        "category" varchar(100) NOT NULL DEFAULT 'Perfumes',
        "price" numeric(10,2) NOT NULL,
        "sale_price" numeric(10,2),
        "stock" integer NOT NULL DEFAULT 0,
        "images" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "sizes" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "fragrance_family" varchar(100) NOT NULL DEFAULT '',
        "notes" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "active" boolean NOT NULL DEFAULT true,
        "featured" boolean NOT NULL DEFAULT false,
        "best_seller" boolean NOT NULL DEFAULT false,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_products" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query('CREATE UNIQUE INDEX "UQ_products_slug" ON "products" ("slug")');
    await queryRunner.query('CREATE UNIQUE INDEX "UQ_products_sku" ON "products" ("sku")');
    await queryRunner.query('CREATE INDEX "IDX_products_category" ON "products" ("category")');
    await queryRunner.query('CREATE INDEX "IDX_products_featured" ON "products" ("featured")');
    await queryRunner.query(`
      CREATE TABLE "orders" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "order_number" varchar(32) NOT NULL,
        "tracking_token_hash" varchar(64) NOT NULL,
        "customer_name" varchar(160) NOT NULL,
        "phone" varchar(30) NOT NULL,
        "email" varchar(254),
        "city" varchar(100) NOT NULL,
        "address" text NOT NULL,
        "postal_code" varchar(20),
        "customer_notes" text,
        "items" jsonb NOT NULL,
        "subtotal" numeric(10,2) NOT NULL,
        "shipping_fee" numeric(10,2) NOT NULL,
        "discount" numeric(10,2) NOT NULL DEFAULT 0,
        "total" numeric(10,2) NOT NULL,
        "payment_method" varchar(20) NOT NULL DEFAULT 'COD',
        "payment_status" varchar(20) NOT NULL DEFAULT 'PENDING',
        "status" varchar(30) NOT NULL DEFAULT 'PENDING',
        "cancellation_reason" text,
        "stock_restored_at" timestamptz,
        "internal_notes" text,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_orders" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query('CREATE UNIQUE INDEX "UQ_orders_number" ON "orders" ("order_number")');
    await queryRunner.query('CREATE INDEX "IDX_orders_status" ON "orders" ("status")');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "orders"');
    await queryRunner.query('DROP TABLE "products"');
  }
}
