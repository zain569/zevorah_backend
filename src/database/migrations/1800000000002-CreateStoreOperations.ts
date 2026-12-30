import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateStoreOperations1800000000002
  implements MigrationInterface
{
  name = 'CreateStoreOperations1800000000002';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "categories" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "name" varchar(100) NOT NULL,
        "slug" varchar(120) NOT NULL,
        "description" text NOT NULL DEFAULT '',
        "image_url" text,
        "active" boolean NOT NULL DEFAULT true,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_categories" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query('CREATE UNIQUE INDEX "UQ_categories_slug" ON "categories" ("slug")');
    await queryRunner.query(`
      CREATE TABLE "coupons" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "code" varchar(40) NOT NULL,
        "discount_type" varchar(12) NOT NULL,
        "discount_value" numeric(10,2) NOT NULL,
        "minimum_order" numeric(10,2) NOT NULL DEFAULT 0,
        "usage_limit" integer,
        "used_count" integer NOT NULL DEFAULT 0,
        "expires_at" timestamptz,
        "active" boolean NOT NULL DEFAULT true,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_coupons" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query('CREATE UNIQUE INDEX "UQ_coupons_code" ON "coupons" ("code")');
    await queryRunner.query(`
      CREATE TABLE "reviews" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "product_id" uuid NOT NULL,
        "order_id" uuid,
        "verified_purchase" boolean NOT NULL DEFAULT false,
        "customer_name" varchar(120) NOT NULL,
        "rating" smallint NOT NULL,
        "comment" text NOT NULL,
        "status" varchar(30) NOT NULL DEFAULT 'PENDING',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_reviews" PRIMARY KEY ("id"),
        CONSTRAINT "FK_reviews_product" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_reviews_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL,
        CONSTRAINT "CHK_reviews_rating" CHECK ("rating" BETWEEN 1 AND 5)
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "newsletter_subscribers" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "email" varchar(254) NOT NULL,
        "consent" boolean NOT NULL DEFAULT true,
        "unsubscribed_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_newsletter_subscribers" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query('CREATE UNIQUE INDEX "UQ_reviews_product_order" ON "reviews" ("product_id", "order_id") WHERE "order_id" IS NOT NULL');
    await queryRunner.query('CREATE UNIQUE INDEX "UQ_newsletter_email_lower" ON "newsletter_subscribers" (lower("email"))');
    await queryRunner.query(`
      CREATE TABLE "contact_messages" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "customer_name" varchar(120) NOT NULL,
        "email" varchar(254) NOT NULL,
        "subject" varchar(180) NOT NULL,
        "message" text NOT NULL,
        "read" boolean NOT NULL DEFAULT false,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_contact_messages" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "website_settings" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "key" varchar(100) NOT NULL,
        "value" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_website_settings" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_website_settings_key" UNIQUE ("key")
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "inventory_history" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "product_id" uuid NOT NULL,
        "quantity_change" integer NOT NULL,
        "stock_after" integer NOT NULL,
        "reason" text NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_inventory_history" PRIMARY KEY ("id"),
        CONSTRAINT "FK_inventory_history_product" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query('CREATE INDEX "IDX_inventory_history_product" ON "inventory_history" ("product_id", "created_at")');
    await queryRunner.query(`
      CREATE TABLE "order_status_history" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "order_id" uuid NOT NULL,
        "from_status" varchar(30),
        "to_status" varchar(30) NOT NULL,
        "note" text,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_order_status_history" PRIMARY KEY ("id"),
        CONSTRAINT "FK_order_status_history_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query('CREATE INDEX "IDX_order_status_history_order" ON "order_status_history" ("order_id", "created_at")');
    await queryRunner.query(`
      ALTER TABLE "products"
      ADD COLUMN "brand" varchar(120) NOT NULL DEFAULT 'ZEVORAH',
      ADD COLUMN "top_notes" jsonb NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN "middle_notes" jsonb NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN "base_notes" jsonb NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN "classification" varchar(80) NOT NULL DEFAULT '',
      ADD COLUMN "low_stock_threshold" integer NOT NULL DEFAULT 5
    `);
    await queryRunner.query('ALTER TABLE "orders" ADD COLUMN "coupon_code" varchar(40)');
    await queryRunner.query('ALTER TABLE "orders" ADD COLUMN "idempotency_key" varchar(80)');
    await queryRunner.query('CREATE UNIQUE INDEX "UQ_orders_idempotency_key" ON "orders" ("idempotency_key") WHERE "idempotency_key" IS NOT NULL');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "orders" DROP COLUMN "idempotency_key", DROP COLUMN "coupon_code"');
    await queryRunner.query('ALTER TABLE "products" DROP COLUMN "low_stock_threshold", DROP COLUMN "classification", DROP COLUMN "base_notes", DROP COLUMN "middle_notes", DROP COLUMN "top_notes", DROP COLUMN "brand"');
    await queryRunner.query('DROP TABLE "order_status_history"');
    await queryRunner.query('DROP TABLE "inventory_history"');
    await queryRunner.query('DROP TABLE "website_settings"');
    await queryRunner.query('DROP TABLE "contact_messages"');
    await queryRunner.query('DROP TABLE "newsletter_subscribers"');
    await queryRunner.query('DROP TABLE "reviews"');
    await queryRunner.query('DROP TABLE "coupons"');
    await queryRunner.query('DROP TABLE "categories"');
  }
}
