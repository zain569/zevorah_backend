import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import { BrandedEmailInput, renderBrandedEmail } from './email.templates.js';

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private client?: Resend;

  constructor(private readonly configService: ConfigService) {}

  async sendEmail(input: SendEmailInput): Promise<string> {
    const apiKey = this.configService.get<string>('RESEND_API_KEY')?.trim();
    const from = this.configService.get<string>('RESEND_FROM_EMAIL')?.trim();
    if (!apiKey || !from) {
      throw new ServiceUnavailableException(
        'Email delivery requires RESEND_API_KEY and RESEND_FROM_EMAIL',
      );
    }

    this.client ??= new Resend(apiKey);
    const { data, error } = await this.client.emails.send({
      from,
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text,
    });

    if (error) {
      this.logger.error(`Resend rejected an email request (${error.name})`);
      throw new ServiceUnavailableException('Email delivery failed');
    }

    return data.id;
  }

  sendBrandedEmail(
    to: string,
    input: BrandedEmailInput,
  ): Promise<string> {
    return this.sendEmail({
      to,
      subject: input.title,
      html: renderBrandedEmail(input),
      text: [input.preheader, ...input.paragraphs].join('\n\n'),
    });
  }
}
