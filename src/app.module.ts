import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { User } from './users/entities/user.entity.js';
import { RefreshSession } from './auth/entities/refresh-session.entity.js';
import { PasswordResetOtp } from './auth/entities/password-reset-otp.entity.js';
import { EmailVerificationToken } from './auth/entities/email-verification-token.entity.js';
import { UsersModule } from './users/users.module.js';
import { EmailModule } from './email/email.module.js';
import { AuthModule } from './auth/auth.module.js';

@Module({
  imports: [
    UsersModule,
    ConfigModule.forRoot({
      isGlobal: true,
    }),

    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: 60_000,
        limit: 60,
      },
    ]),

    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const secret = configService.get<string>('JWT_SECRET');
        if (!secret || Buffer.byteLength(secret) < 32) {
          throw new Error('JWT_SECRET must be set to at least 32 bytes');
        }

        return {
          secret,
          signOptions: {
            expiresIn: '15m' as const,
            algorithm: 'HS256' as const,
          },
          verifyOptions: { algorithms: ['HS256'] as const },
        };
      },
    }),

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        url: configService.get<string>('DATABASE_URL'),
        entities: [
          User,
          RefreshSession,
          PasswordResetOtp,
          EmailVerificationToken,
        ],
        synchronize: false,
        ssl: {
          rejectUnauthorized: true,
        },
      }),
    }),

    EmailModule,
    AuthModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
