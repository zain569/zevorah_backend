import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Order } from '../catalog/order.entity.js';
import { EmailModule } from '../email/email.module.js';
import { SafepayController } from './safepay.controller.js';
import { SafepayWebhookEvent } from './safepay-webhook-event.entity.js';
import { SafepayService } from './safepay.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Order, SafepayWebhookEvent]), EmailModule],
  controllers: [SafepayController],
  providers: [SafepayService],
  exports: [SafepayService],
})
export class SafepayModule {}
