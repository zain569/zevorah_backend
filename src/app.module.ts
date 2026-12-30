import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminModule } from './admin/admin.module.js';
import { Admin } from './admin/entities/admin.entity.js';
import { AdminSession } from './admin/entities/admin-session.entity.js';
import { AdminSetupState } from './admin/entities/admin-setup-state.entity.js';
import { CreateAdminAuthTables1800000000000 } from './database/migrations/1800000000000-CreateAdminAuthTables.js';
import { CreateCatalogTables1800000000001 } from './database/migrations/1800000000001-CreateCatalogTables.js';
import { EmailModule } from './email/email.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { Product } from './catalog/product.entity.js';
import { Order } from './catalog/order.entity.js';
import { CreateStoreOperations1800000000002 } from './database/migrations/1800000000002-CreateStoreOperations.js';
import { AddUuidDefaults1800000000003 } from './database/migrations/1800000000003-AddUuidDefaults.js';
import { SafepayPaymentSupport1800000000004 } from './database/migrations/1800000000004-SafepayPaymentSupport.js';
import { Category, ContactMessage, Coupon, InventoryHistory, NewsletterSubscriber, OrderStatusHistory, Review, WebsiteSetting } from './catalog/platform.entity.js';
import { StoreOperationsModule } from './catalog/store-operations.module.js';
import { SafepayWebhookEvent } from './payments/safepay-webhook-event.entity.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const secret = configService.getOrThrow<string>('JWT_SECRET');
        const expiresIn = Number(
          configService.get<string>('JWT_ACCESS_TOKEN_TTL_SECONDS') ?? 900,
        );

        if (Buffer.byteLength(secret) < 32) {
          throw new Error('JWT_SECRET must be at least 32 bytes');
        }
        if (
          !Number.isSafeInteger(expiresIn) ||
          expiresIn < 60 ||
          expiresIn > 86_400
        ) {
          throw new Error(
            'JWT_ACCESS_TOKEN_TTL_SECONDS must be between 60 and 86400',
          );
        }

        return {
          secret,
          signOptions: { expiresIn, algorithm: 'HS256' as const },
          verifyOptions: { algorithms: ['HS256'] as const },
        };
      },
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        url: configService.getOrThrow<string>('DATABASE_URL'),
        entities: [Admin, AdminSession, AdminSetupState, Product, Order, Category, Coupon, Review, NewsletterSubscriber, ContactMessage, WebsiteSetting, InventoryHistory, OrderStatusHistory, SafepayWebhookEvent],
        migrations: [CreateAdminAuthTables1800000000000, CreateCatalogTables1800000000001, CreateStoreOperations1800000000002, AddUuidDefaults1800000000003, SafepayPaymentSupport1800000000004],
        migrationsRun: false,
        synchronize: false,
        ssl: {
          rejectUnauthorized: true,
        },
      }),
    }),
    AdminModule,
    CatalogModule,
    StoreOperationsModule,
    EmailModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
