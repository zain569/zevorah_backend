import {
  Controller,
  Body,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Redirect,
  Req,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { IncomingHttpHeaders } from 'node:http';
import { SafepayService } from './safepay.service.js';

type RawBodyRequest = { headers: IncomingHttpHeaders; rawBody?: Buffer };

@Controller('api/payments/safepay')
export class SafepayController {
  constructor(private readonly safepay: SafepayService) {}

  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  @SkipThrottle()
  webhook(@Req() request: RawBodyRequest) {
    const signature = request.headers['x-sfpy-signature'];
    return this.safepay.handleWebhook(
      request.rawBody,
      typeof signature === 'string' ? signature : undefined,
    );
  }

  @Get('return')
  @Redirect()
  paymentReturn(
    @Query('tracker') tracker: string | undefined,
  ) {
    return this.safepay.handleReturn(tracker);
  }

  @Post('return')
  @Redirect()
  paymentReturnPost(@Body() body: Record<string, unknown>) {
    const tracker = typeof body.tracker === 'string' ? body.tracker : undefined;
    return this.safepay.handleReturn(tracker);
  }

  @Get('cancel')
  @Redirect()
  cancel(@Query('orderId') orderId: string | undefined) {
    return this.safepay.handleCancel(orderId);
  }
}
