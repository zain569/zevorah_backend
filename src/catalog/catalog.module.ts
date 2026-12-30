import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminAuthGuard } from '../admin/admin-auth.guard.js';
import { Admin } from '../admin/entities/admin.entity.js';
import { AdminSession } from '../admin/entities/admin-session.entity.js';
import { Order } from './order.entity.js';
import { Product } from './product.entity.js';
import { CatalogController } from './catalog.controller.js';
import { CatalogService } from './catalog.service.js';
import { Coupon, InventoryHistory, OrderStatusHistory, WebsiteSetting } from './platform.entity.js';
import { EmailModule } from '../email/email.module.js';
import { SafepayModule } from '../payments/safepay.module.js';

@Module({
  imports: [TypeOrmModule.forFeature([Product, Order, Admin, AdminSession, Coupon, InventoryHistory, OrderStatusHistory, WebsiteSetting]), EmailModule, SafepayModule],
  controllers: [CatalogController],
  providers: [CatalogService, AdminAuthGuard],
})
export class CatalogModule {}
