import { MigrationInterface, QueryRunner } from 'typeorm';

export class SafepayPaymentSupport1800000000004 implements MigrationInterface {
  name = 'SafepayPaymentSupport1800000000004';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE "orders" ADD COLUMN "safepay_tracker" varchar(120)',
    );
    await queryRunner.query(
      'CREATE UNIQUE INDEX "UQ_orders_safepay_tracker" ON "orders" ("safepay_tracker") WHERE "safepay_tracker" IS NOT NULL',
    );
    await queryRunner.query(`
      CREATE TABLE "safepay_webhook_events" (
        "event_id" varchar(255) NOT NULL,
        "event_type" varchar(120) NOT NULL,
        "received_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_safepay_webhook_events" PRIMARY KEY ("event_id")
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "safepay_webhook_events"');
    await queryRunner.query('DROP INDEX "UQ_orders_safepay_tracker"');
    await queryRunner.query('ALTER TABLE "orders" DROP COLUMN "safepay_tracker"');
  }
}
