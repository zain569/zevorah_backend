import { Module } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { AuthController } from './auth.controller.js';
import { UsersModule } from '../users/users.module.js';
import { EmailModule } from '../email/email.module.js';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RefreshSession } from './entities/refresh-session.entity.js';
import { PasswordResetOtp } from './entities/password-reset-otp.entity.js';
import { EmailVerificationToken } from './entities/email-verification-token.entity.js';
import { CsrfGuard } from './csrf.guard.js';
import { RolesGuard } from './roles.guard.js';

@Module({
  imports: [
    UsersModule,
    EmailModule,
    TypeOrmModule.forFeature([
      RefreshSession,
      PasswordResetOtp,
      EmailVerificationToken,
    ]),
  ],
  controllers: [AuthController],
  providers: [AuthService, CsrfGuard, RolesGuard],
  exports: [AuthService, CsrfGuard, RolesGuard],
})
export class AuthModule {}
