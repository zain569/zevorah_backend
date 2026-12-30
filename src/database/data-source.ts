import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { Admin } from '../admin/entities/admin.entity.js';
import { AdminSession } from '../admin/entities/admin-session.entity.js';
import { AdminSetupState } from '../admin/entities/admin-setup-state.entity.js';
import { CreateAdminAuthTables1800000000000 } from './migrations/1800000000000-CreateAdminAuthTables.js';
import { CreateCatalogTables1800000000001 } from './migrations/1800000000001-CreateCatalogTables.js';
import { Product } from '../catalog/product.entity.js';
import { Order } from '../catalog/order.entity.js';
import { CreateStoreOperations1800000000002 } from './migrations/1800000000002-CreateStoreOperations.js';
import { AddUuidDefaults1800000000003 } from './migrations/1800000000003-AddUuidDefaults.js';
import { SafepayPaymentSupport1800000000004 } from './migrations/1800000000004-SafepayPaymentSupport.js';
import { Category, ContactMessage, Coupon, InventoryHistory, NewsletterSubscriber, OrderStatusHistory, Review, WebsiteSetting } from '../catalog/platform.entity.js';
import { SafepayWebhookEvent } from '../payments/safepay-webhook-event.entity.js';

const databaseUrl = process.env.DATABASE_URL_UNPOOLED;
if (!databaseUrl) {
  throw new Error('DATABASE_URL_UNPOOLED is required for migration commands');
}

export default new DataSource({
  type: 'postgres',
  url: databaseUrl,
  entities: [Admin, AdminSession, AdminSetupState, Product, Order, Category, Coupon, Review, NewsletterSubscriber, ContactMessage, WebsiteSetting, InventoryHistory, OrderStatusHistory, SafepayWebhookEvent],
  migrations: [CreateAdminAuthTables1800000000000, CreateCatalogTables1800000000001, CreateStoreOperations1800000000002, AddUuidDefaults1800000000003, SafepayPaymentSupport1800000000004],
  migrationsRun: false,
  synchronize: false,
  ssl: { rejectUnauthorized: true },
});
