import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAdminAuthTables1800000000000
  implements MigrationInterface
{
  name = 'CreateAdminAuthTables1800000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "admins" (
        "id" uuid NOT NULL,
        "email" varchar(254) NOT NULL,
        "password_hash" varchar(60) NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_admins" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      'CREATE UNIQUE INDEX "UQ_admins_email_lower" ON "admins" (lower("email"))',
    );
    await queryRunner.query(
      'CREATE UNIQUE INDEX "UQ_admins_singleton" ON "admins" ((1))',
    );
    await queryRunner.query(`
      CREATE TABLE "admin_sessions" (
        "jti" uuid NOT NULL,
        "admin_id" uuid NOT NULL,
        "expires_at" timestamptz NOT NULL,
        "revoked_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_admin_sessions" PRIMARY KEY ("jti"),
        CONSTRAINT "FK_admin_sessions_admin"
          FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      'CREATE INDEX "IDX_admin_sessions_admin_id" ON "admin_sessions" ("admin_id")',
    );
    await queryRunner.query(`
      CREATE TABLE "admin_setup_state" (
        "id" smallint NOT NULL DEFAULT 1,
        "completed_at" timestamptz,
        CONSTRAINT "PK_admin_setup_state" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_admin_setup_state_singleton" CHECK ("id" = 1)
      )
    `);
    await queryRunner.query(
      'INSERT INTO "admin_setup_state" ("id", "completed_at") VALUES (1, NULL)',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "admin_setup_state"');
    await queryRunner.query('DROP TABLE "admin_sessions"');
    await queryRunner.query('DROP TABLE "admins"');
  }
}
