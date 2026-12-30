import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminAuthGuard } from '../admin/admin-auth.guard.js';
import { Admin } from '../admin/entities/admin.entity.js';
import { AdminSession } from '../admin/entities/admin-session.entity.js';
import { EmailModule } from '../email/email.module.js';
import { Order } from './order.entity.js';
import { Product } from './product.entity.js';
import {
  Category,
  ContactMessage,
  Coupon,
  InventoryHistory,
  NewsletterSubscriber,
  OrderStatusHistory,
  Review,
  WebsiteSetting,
} from './platform.entity.js';
import { StoreOperationsController } from './store-operations.controller.js';
import { StoreOperationsService } from './store-operations.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([
    Product, Order, Admin, AdminSession, Category, Coupon, Review, NewsletterSubscriber,
    ContactMessage, WebsiteSetting, InventoryHistory, OrderStatusHistory,
  ]), EmailModule],
  controllers: [StoreOperationsController],
  providers: [StoreOperationsService, AdminAuthGuard],
})
export class StoreOperationsModule {}
