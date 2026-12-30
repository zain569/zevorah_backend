import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AdminAuthGuard } from '../admin/admin-auth.guard.js';
import { CatalogService } from './catalog.service.js';
import type { OrderStatus } from './order.entity.js';

@Controller('api')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('products') list(@Query() query: Record<string, string>) { return this.catalog.list(query); }
  @Get('products/featured') featured() { return this.catalog.list({ featured: 'true', limit: '8' }); }
  @Get('products/best-sellers') bestSellers() { return this.catalog.list({ bestSeller: 'true', limit: '8' }); }
  @Get('products/new-arrivals') newArrivals() { return this.catalog.list({ sort: 'newest', limit: '8' }); }
  @Get('products/search') search(@Query('q') q: string) { return this.catalog.search(q); }
  @Get('products/:slug') product(@Param('slug') slug: string) { return this.catalog.bySlug(slug); }
  @Post('orders') createOrder(@Body() input: Record<string, unknown>) { return this.catalog.createOrder(input); }
  @Get('orders/track') track(@Query('number') number: string, @Query('token') token: string) { return this.catalog.track(number, token); }

  @Get('admin/dashboard') @UseGuards(AdminAuthGuard) dashboard() { return this.catalog.dashboard(); }
  @Get('admin/orders') @UseGuards(AdminAuthGuard) orders(@Query() query: Record<string, string>) { return this.catalog.listOrders(query); }
  @Patch('admin/orders/:id/status') @UseGuards(AdminAuthGuard) status(@Param('id') id: string, @Body() input: { status: OrderStatus; reason?: string }) { return this.catalog.setStatus(id, input.status, input.reason); }
  @Get('admin/orders/:id') @UseGuards(AdminAuthGuard) orderDetails(@Param('id') id: string) { return this.catalog.orderById(id); }
  @Patch('admin/orders/:id/payment') @UseGuards(AdminAuthGuard) paymentStatus(@Param('id') id: string, @Body() input: { status: string }) { return this.catalog.updatePaymentStatus(id, input.status); }
  @Post('admin/orders/:id/cancel') @UseGuards(AdminAuthGuard) cancel(@Param('id') id: string, @Body() input: { reason?: string }) { return this.catalog.setStatus(id, 'CANCELLED', input.reason); }
  @Get('admin/orders/:id/invoice') @UseGuards(AdminAuthGuard) invoice(@Param('id') id: string) { return this.catalog.orderById(id); }
  @Get('admin/products') @UseGuards(AdminAuthGuard) adminProducts(@Query() query: Record<string, string>) { return this.catalog.list({ ...query, includeInactive: 'true' }); }
  @Get('admin/products/:id') @UseGuards(AdminAuthGuard) adminProduct(@Param('id') id: string) { return this.catalog.productById(id); }
  @Post('admin/products') @UseGuards(AdminAuthGuard) addProduct(@Body() input: Record<string, unknown>) { return this.catalog.saveProduct(input); }
  @Patch('admin/products/:id') @UseGuards(AdminAuthGuard) updateProduct(@Param('id') id: string, @Body() input: Record<string, unknown>) { return this.catalog.saveProduct(input, id); }
  @Post('admin/products/:id/archive') @UseGuards(AdminAuthGuard) archiveProduct(@Param('id') id: string) { return this.catalog.archiveProduct(id); }
  @Delete('admin/products/:id') @UseGuards(AdminAuthGuard) deleteProduct(@Param('id') id: string) { return this.catalog.archiveProduct(id); }
  @Post('admin/orders/:id/notes') @UseGuards(AdminAuthGuard) orderNotes(@Param('id') id: string, @Body() input: { notes: string }) { return this.catalog.setNotes(id, input.notes); }
}
