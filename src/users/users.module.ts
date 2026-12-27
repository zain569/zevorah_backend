import { Module } from '@nestjs/common';
import { UsersService } from './users.service.js';
import { UsersController } from './users.controller.js';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from './entities/user.entity.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { EmailModule } from '../email/email.module.js';
import { EmailVerificationToken } from '../auth/entities/email-verification-token.entity.js';
import { CsrfGuard } from '../auth/csrf.guard.js';
import { RolesGuard } from '../auth/roles.guard.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, EmailVerificationToken]),
    EmailModule,
  ],
  controllers: [UsersController],
  providers: [UsersService, JwtAuthGuard, CsrfGuard, RolesGuard],
  exports: [UsersService, JwtAuthGuard, CsrfGuard, RolesGuard],
})
export class UsersModule {}
