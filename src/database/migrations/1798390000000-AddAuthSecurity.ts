import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAuthSecurity1798390000000 implements MigrationInterface {
  name = 'AddAuthSecurity1798390000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
        ADD COLUMN "accountStatus" character varying(20) NOT NULL DEFAULT 'ACTIVE',
        ADD COLUMN "emailVerified" boolean NOT NULL DEFAULT true,
        ADD COLUMN "passwordChangedAt" TIMESTAMPTZ,
        ADD COLUMN "tokenVersion" integer NOT NULL DEFAULT 0,
        ADD COLUMN "deletedAt" TIMESTAMPTZ
    `);
    await queryRunner.query(`
      ALTER TABLE "users"
        ADD CONSTRAINT "CHK_users_account_status"
        CHECK ("accountStatus" IN ('ACTIVE', 'SUSPENDED', 'DEACTIVATED'))
    `);
    await queryRunner.query(`
      ALTER TABLE "users"
        ADD CONSTRAINT "CHK_users_role"
        CHECK ("role" IN ('CUSTOMER', 'ADMIN'))
    `);
    await queryRunner.query(`
      ALTER TABLE "users" ALTER COLUMN "emailVerified" SET DEFAULT false
    `);

    await queryRunner.query(`
      CREATE TABLE "refresh_sessions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "userId" uuid NOT NULL,
        "tokenHash" character varying(64) NOT NULL,
        "expiresAt" TIMESTAMPTZ NOT NULL,
        "revokedAt" TIMESTAMPTZ,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_refresh_sessions" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_refresh_sessions_token_hash" UNIQUE ("tokenHash"),
        CONSTRAINT "FK_refresh_sessions_user"
          FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      'CREATE INDEX "IDX_refresh_sessions_user_id" ON "refresh_sessions" ("userId")',
    );

    await queryRunner.query(`
      CREATE TABLE "password_reset_otps" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "userId" uuid NOT NULL,
        "otpHash" character varying(64) NOT NULL,
        "expiresAt" TIMESTAMPTZ NOT NULL,
        "attempts" integer NOT NULL DEFAULT 0,
        "resetTokenHash" character varying(64),
        "verifiedAt" TIMESTAMPTZ,
        "usedAt" TIMESTAMPTZ,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_password_reset_otps" PRIMARY KEY ("id"),
        CONSTRAINT "FK_password_reset_otps_user"
          FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      'CREATE INDEX "IDX_password_reset_otps_user_created" ON "password_reset_otps" ("userId", "createdAt")',
    );

    await queryRunner.query(`
      CREATE TABLE "email_verification_tokens" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "userId" uuid NOT NULL,
        "tokenHash" character varying(64) NOT NULL,
        "pendingEmail" character varying(255) NOT NULL,
        "purpose" character varying(20) NOT NULL,
        "expiresAt" TIMESTAMPTZ NOT NULL,
        "usedAt" TIMESTAMPTZ,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_email_verification_tokens" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_email_verification_tokens_hash" UNIQUE ("tokenHash"),
        CONSTRAINT "CHK_email_verification_tokens_purpose"
          CHECK ("purpose" IN ('REGISTRATION', 'EMAIL_CHANGE')),
        CONSTRAINT "FK_email_verification_tokens_user"
          FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      'CREATE INDEX "IDX_email_verification_tokens_user" ON "email_verification_tokens" ("userId")',
    );
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM "users"
          GROUP BY LOWER("email")
          HAVING COUNT(*) > 1
        ) THEN
          RAISE EXCEPTION 'Duplicate case-insensitive user emails must be resolved before applying auth migration';
        END IF;
      END;
      $$
    `);
    await queryRunner.query(
      'CREATE UNIQUE INDEX "UQ_users_email_lower" ON "users" (LOWER("email"))',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX "UQ_users_email_lower"');
    await queryRunner.query('DROP TABLE "email_verification_tokens"');
    await queryRunner.query('DROP TABLE "password_reset_otps"');
    await queryRunner.query('DROP TABLE "refresh_sessions"');
    await queryRunner.query(`
      ALTER TABLE "users"
        DROP CONSTRAINT "CHK_users_account_status",
        DROP CONSTRAINT "CHK_users_role",
        DROP COLUMN "deletedAt",
        DROP COLUMN "tokenVersion",
        DROP COLUMN "passwordChangedAt",
        DROP COLUMN "emailVerified",
        DROP COLUMN "accountStatus"
    `);
  }
}
