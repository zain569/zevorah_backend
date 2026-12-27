import 'dotenv/config';
import { DataSource } from 'typeorm';
import { User } from '../users/entities/user.entity.js';
import { RefreshSession } from '../auth/entities/refresh-session.entity.js';
import { PasswordResetOtp } from '../auth/entities/password-reset-otp.entity.js';
import { EmailVerificationToken } from '../auth/entities/email-verification-token.entity.js';

export const AppDataSource = new DataSource({
  type: 'postgres',

  url: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL,

  entities: [User, RefreshSession, PasswordResetOtp, EmailVerificationToken],

  migrations: [import.meta.dirname + '/migrations/*{.ts,.js}'],

  ssl: {
    rejectUnauthorized: true,
  },

  synchronize: false,

  migrationsRun: false,
});
