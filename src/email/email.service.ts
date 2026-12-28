import { Injectable, Logger, OnModuleInit } from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';

@Injectable()
export class EmailService implements OnModuleInit {
  private resend?: Resend;
  private fromEmail?: string;
  private readonly logger = new Logger(EmailService.name);

  constructor(private readonly configService: ConfigService) {}

  onModuleInit(): void {
    const apiKey = this.configService.get<string>('RESEND_API_KEY')?.trim();
    this.fromEmail = this.configService
      .get<string>('RESEND_FROM_EMAIL')
      ?.trim();

    this.resend = apiKey ? new Resend(apiKey) : undefined;
  }

  async sendEmail(to: string, subject: string, html: string) {
    if (!this.resend || !this.fromEmail) {
      const missing = [
        !this.resend && 'RESEND_API_KEY',
        !this.fromEmail && 'RESEND_FROM_EMAIL',
      ].filter(Boolean);

      this.logger.error(
        `Email sending failed: missing required configuration: ${missing.join(', ')}`,
      );
      return false;
    }

    try {
      const { data, error } = await this.resend.emails.send({
        from: this.fromEmail,
        to,
        subject,
        html,
      });

      if (error) {
        this.logger.error(`Email sending failed: ${error.message}`);
        return false;
      }

      this.logger.log(`Email sent successfully: ${data.id}`);

      return true;
    } catch (error) {
      this.logger.error(
        'Email sending failed',
        error instanceof Error ? error.stack : String(error),
      );
      return false;
    }
  }

  async sendWelcomeEmail(firstName: string, email: string) {
    return this.sendBrandedEmail(
      email,
      'Welcome to ZEVORAH',
      `<p>Dear ${this.escapeHtml(firstName)},</p>
       <p>Thank you for joining ZEVORAH. Discover fragrances that express your
       personality and make every moment memorable.</p>`,
    );
  }

  async sendPasswordResetOtp(email: string, firstName: string, otp: string) {
    return this.sendBrandedEmail(
      email,
      'Your password reset code',
      `<p>Dear ${this.escapeHtml(firstName)},</p>
       <p>Use this code to reset your password:</p>
       <p style="font-size:30px;letter-spacing:8px;color:#a17b4c;font-weight:bold">
         ${this.escapeHtml(otp)}
       </p>
       <p>This code expires in five minutes. If you did not request a reset,
       you can ignore this message.</p>`,
    );
  }

  async sendPasswordChanged(email: string, firstName: string) {
    return this.sendBrandedEmail(
      email,
      'Your password was changed',
      `<p>Dear ${this.escapeHtml(firstName)},</p>
       <p>Your ZEVORAH password was changed successfully. If you did not make
       this change, contact our support team immediately.</p>`,
    );
  }

  async sendEmailVerification(
    email: string,
    firstName: string,
    verificationUrl: string,
  ) {
    return this.sendBrandedEmail(
      email,
      'Verify your ZEVORAH email address',
      `<p>Dear ${this.escapeHtml(firstName)},</p>
       <p>Confirm your email address using the secure link below. The link
       expires in 24 hours.</p>
       <p><a href="${this.escapeHtml(verificationUrl)}"
       style="color:#a17b4c;font-weight:bold">Verify email address</a></p>`,
    );
  }

  async sendAccountStatus(
    email: string,
    firstName: string,
    status: 'SUSPENDED' | 'ACTIVE',
  ) {
    const message =
      status === 'SUSPENDED'
        ? 'Your account has been suspended. Please contact support if you believe this is a mistake.'
        : 'Your account has been reactivated and you can sign in again.';

    return this.sendBrandedEmail(
      email,
      status === 'SUSPENDED' ? 'Account status update' : 'Account reactivated',
      `<p>Dear ${this.escapeHtml(firstName)},</p><p>${message}</p>`,
    );
  }

  private sendBrandedEmail(to: string, subject: string, content: string) {
    const html = `
      <!DOCTYPE html>
      <html>
      <body style="margin:0;padding:35px 15px;background:#f7f4ee;
        font-family:Arial,sans-serif;color:#333">
        <div style="max-width:600px;margin:auto;background:#fff;padding:40px 30px;
          border:1px solid #eee6da">
          <h1 style="text-align:center;color:#a17b4c;letter-spacing:6px">
            ZEVORAH
          </h1>
          <p style="text-align:center;color:#a17b4c;font-style:italic">
            Where Fragrance Becomes Identity
          </p>
          <hr style="border:0;border-top:1px solid #eee6da">
          <h2>${this.escapeHtml(subject)}</h2>
          <div style="font-size:15px;line-height:1.8">${content}</div>
          <hr style="border:0;border-top:1px solid #eee6da">
          <p style="font-size:12px;color:#888;text-align:center">
            ZEVORAH — Where Fragrance Becomes Identity
          </p>
        </div>
      </body>
      </html>`;
    return this.sendEmail(to, subject, html);
  }

  private escapeHtml(value: string): string {
    return value.replace(/[&<>"']/g, (char) => {
      const entities: Record<string, string> = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      };

      return entities[char];
    });
  }
}
