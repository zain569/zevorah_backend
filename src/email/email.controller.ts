
import {
  Controller,
  Post,
  Body,
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';

import { EmailService } from './email.service.js';

@Controller('email')
export class EmailController {
  constructor(private readonly emailService: EmailService) {}

  @Post('test')
  async testEmail(
    @Body() body: { email: string },
  ) {
    if (!body.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) {
      throw new BadRequestException('Valid email is required');
    }

    const result = await this.emailService.sendWelcomeEmail(
      'ZEVORAH Customer',
      body.email,
    );

    if (!result) {
      throw new InternalServerErrorException('Email sending failed');
    }

    return {
      success: true,
      message: 'Welcome email sent successfully!',
    };
  }
}
