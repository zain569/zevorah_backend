import {
  Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { AdminAuthGuard } from '../admin/admin-auth.guard.js';
import { StoreOperationsService } from './store-operations.service.js';

@Controller('api')
export class StoreOperationsController {
  constructor(
    private readonly store: StoreOperationsService,
    private readonly config: ConfigService,
  ) {}

  @Get('categories') categories() { return this.store.categories(); }
  @Post('newsletter') subscribe(@Body() input: { email: string; consent: boolean }) { return this.store.subscribe(input); }
  @Post('newsletter/unsubscribe') unsubscribe(@Body() input: { email: string }) { return this.store.unsubscribe(input.email); }
  @Post('contact') contact(@Body() input: Record<string, unknown>) { return this.store.createMessage(input); }
  @Get('reviews/product/:productId') publicReviews(@Param('productId') id: string) { return this.store.publicReviews(id); }
  @Get('reviews/featured') featuredReviews() { return this.store.featuredReviews(); }
  @Post('reviews') createReview(@Body() input: Record<string, unknown>) { return this.store.createReview(input); }
  @Post('coupons/validate') validateCoupon(@Body() input: { code: string; subtotal: number }) { return this.store.validateCoupon(input.code, input.subtotal); }
  @Get('website/settings') settings() { return this.store.settings(); }

  @UseGuards(AdminAuthGuard)
  @Get('admin/categories') adminCategories() { return this.store.categories(true); }
  @UseGuards(AdminAuthGuard)
  @Post('admin/categories') addCategory(@Body() input: Record<string, unknown>) { return this.store.saveCategory(input); }
  @UseGuards(AdminAuthGuard)
  @Patch('admin/categories/:id') editCategory(@Param('id') id: string, @Body() input: Record<string, unknown>) { return this.store.saveCategory(input, id); }
  @UseGuards(AdminAuthGuard)
  @Delete('admin/categories/:id') removeCategory(@Param('id') id: string) { return this.store.archiveCategory(id); }

  @UseGuards(AdminAuthGuard)
  @Get('admin/customers') customers(@Query('search') search?: string) { return this.store.customers(search); }
  @UseGuards(AdminAuthGuard)
  @Get('admin/inventory') inventory() { return this.store.inventory(); }
  @UseGuards(AdminAuthGuard)
  @Post('admin/inventory/adjust') adjustInventory(@Body() input: Record<string, unknown>) { return this.store.adjustInventory(input); }
  @UseGuards(AdminAuthGuard)
  @Get('admin/inventory/history') inventoryHistory() { return this.store.inventoryHistory(); }
  @UseGuards(AdminAuthGuard)
  @Get('admin/coupons') coupons() { return this.store.coupons(); }
  @UseGuards(AdminAuthGuard)
  @Post('admin/coupons') addCoupon(@Body() input: Record<string, unknown>) { return this.store.saveCoupon(input); }
  @UseGuards(AdminAuthGuard)
  @Patch('admin/coupons/:id') editCoupon(@Param('id') id: string, @Body() input: Record<string, unknown>) { return this.store.saveCoupon(input, id); }
  @UseGuards(AdminAuthGuard)
  @Delete('admin/coupons/:id') removeCoupon(@Param('id') id: string) { return this.store.deleteCoupon(id); }
  @UseGuards(AdminAuthGuard)
  @Get('admin/reviews') reviews() { return this.store.reviews(); }
  @UseGuards(AdminAuthGuard)
  @Patch('admin/reviews/:id') reviewStatus(@Param('id') id: string, @Body() input: { status: string }) { return this.store.setReviewStatus(id, input.status); }
  @UseGuards(AdminAuthGuard)
  @Delete('admin/reviews/:id') removeReview(@Param('id') id: string) { return this.store.deleteReview(id); }
  @UseGuards(AdminAuthGuard)
  @Get('admin/newsletter') subscribers() { return this.store.subscribers(); }
  @UseGuards(AdminAuthGuard)
  @Delete('admin/newsletter/:id') removeSubscriber(@Param('id') id: string) { return this.store.deleteSubscriber(id); }
  @UseGuards(AdminAuthGuard)
  @Get('admin/contact') messages() { return this.store.messages(); }
  @UseGuards(AdminAuthGuard)
  @Patch('admin/contact/:id') messageRead(@Param('id') id: string, @Body() input: { read: boolean }) { return this.store.setMessageRead(id, input.read); }
  @UseGuards(AdminAuthGuard)
  @Delete('admin/contact/:id') removeMessage(@Param('id') id: string) { return this.store.deleteMessage(id); }
  @UseGuards(AdminAuthGuard)
  @Patch('admin/website/settings') saveSettings(@Body() input: Record<string, unknown>) { return this.store.saveSettings(input); }
  @UseGuards(AdminAuthGuard)
  @Get('admin/analytics') analytics(@Query('period') period?: string) { return this.store.analytics(period); }
  @UseGuards(AdminAuthGuard)
  @Get('admin/reports/sales') salesReport() { return this.store.salesReport(); }
  @UseGuards(AdminAuthGuard)
  @Get('admin/cloudinary/signature') cloudinarySignature() {
    const cloudName = this.config.get<string>('CLOUDINARY_CLOUD_NAME');
    const apiKey = this.config.get<string>('CLOUDINARY_API_KEY');
    const apiSecret = this.config.get<string>('CLOUDINARY_API_SECRET');
    if (!cloudName || !apiKey || !apiSecret) {
      throw new Error('Cloudinary credentials are not configured');
    }
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = 'zevorah/products';
    const signature = createHash('sha1')
      .update(`folder=${folder}&timestamp=${timestamp}${apiSecret}`)
      .digest('hex');
    return { cloudName, apiKey, timestamp, folder, signature };
  }
}
