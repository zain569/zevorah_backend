import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUuidDefaults1800000000003 implements MigrationInterface {
  name = 'AddUuidDefaults1800000000003';

  async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of [
      'products',
      'orders',
      'categories',
      'coupons',
      'reviews',
      'newsletter_subscribers',
      'contact_messages',
      'website_settings',
      'inventory_history',
      'order_status_history',
    ]) {
      await queryRunner.query(
        `ALTER TABLE "${table}" ALTER COLUMN "id" SET DEFAULT gen_random_uuid()`,
      );
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of [
      'order_status_history',
      'inventory_history',
      'website_settings',
      'contact_messages',
      'newsletter_subscribers',
      'reviews',
      'coupons',
      'categories',
      'orders',
      'products',
    ]) {
      await queryRunner.query(
        `ALTER TABLE "${table}" ALTER COLUMN "id" DROP DEFAULT`,
      );
    }
  }
}
