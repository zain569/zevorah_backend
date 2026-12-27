import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { CookieOptions, Request, Response } from 'express';
import { randomBytes } from 'node:crypto';
import { CreateUserDto } from '../users/dto/create-user.dto.js';
import { LoginDto } from './dto/login.dto.js';
import {
  ChangePasswordDto,
  ResetPasswordDto,
} from './dto/reset-password.dto.js';
import {
  EmailDto,
  VerifyEmailDto,
  VerifyResetOtpDto,
} from './dto/email.dto.js';
import { AuthService } from './auth.service.js';
import { getCookie } from './cookie.util.js';
import { CsrfGuard, RequireCsrf } from './csrf.guard.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import type { AuthenticatedRequest } from './jwt-auth.guard.js';

const ACCESS_COOKIE = 'access_token';
const REFRESH_COOKIE = 'refresh_token';
const CSRF_COOKIE = 'csrf_token';
const ACCESS_LIFETIME_MS = 15 * 60 * 1000;
const REFRESH_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  register(@Body() input: CreateUserDto) {
    return this.authService.register(input);
  }

  @Get('csrf')
  csrf(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const existing = getCookie(request, CSRF_COOKIE);
    if (existing) {
      return { csrfToken: existing };
    }

    const csrfToken = randomBytes(32).toString('base64url');
    response.cookie(CSRF_COOKIE, csrfToken, {
      ...this.cookieOptions(),
      httpOnly: false,
      maxAge: REFRESH_LIFETIME_MS,
    });
    return { csrfToken };
  }

  @Post('login')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @RequireCsrf()
  @UseGuards(CsrfGuard)
  async login(
    @Body() input: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.login(input.email, input.password);
    this.setAuthCookies(response, result);
    return {
      user: result.user,
      csrfToken: result.csrfToken,
    };
  }

  @Post('refresh')
  @UseGuards(CsrfGuard)
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const tokens = await this.authService.refresh(
      getCookie(request, REFRESH_COOKIE),
    );
    this.setAuthCookies(response, tokens);
    return { csrfToken: tokens.csrfToken };
  }

  @Post('logout')
  @UseGuards(CsrfGuard)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.authService.logout(getCookie(request, REFRESH_COOKIE));
    this.clearAuthCookies(response);
    return { success: true };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@Req() request: AuthenticatedRequest) {
    return this.authService.me(request.user.sub);
  }

  @Post('verify-email')
  verifyEmail(@Body() input: VerifyEmailDto) {
    return this.authService.verifyEmail(input.token);
  }

  @Post('resend-verification')
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  async resendVerification(@Body() input: EmailDto) {
    await this.authService.resendEmailVerification(input.email);
    return {
      message: 'If that account needs verification, an email has been sent.',
    };
  }

  @Post('forgot-password')
  @Throttle({ default: { limit: 3, ttl: 15 * 60_000 } })
  async forgotPassword(@Body() input: EmailDto) {
    await this.authService.requestPasswordReset(input.email);
    return {
      message: 'If an eligible account exists, a reset code has been sent.',
    };
  }

  @Post('verify-reset-otp')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async verifyResetOtp(@Body() input: VerifyResetOtpDto) {
    const resetToken = await this.authService.verifyResetOtp(
      input.email,
      input.otp,
    );
    return { resetToken };
  }

  @Post('reset-password')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async resetPassword(@Body() input: ResetPasswordDto) {
    const emailSent = await this.authService.resetPassword(input);
    return { success: true, emailSent };
  }

  @Post('change-password')
  @UseGuards(JwtAuthGuard, CsrfGuard)
  async changePassword(
    @Req() request: AuthenticatedRequest,
    @Body() input: ChangePasswordDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const emailSent = await this.authService.changePassword(
      request.user.sub,
      input,
    );
    this.clearAuthCookies(response);
    return { success: true, emailSent };
  }

  private setAuthCookies(
    response: Response,
    tokens: {
      accessToken: string;
      refreshToken: string;
      csrfToken: string;
    },
  ) {
    response.cookie(ACCESS_COOKIE, tokens.accessToken, {
      ...this.cookieOptions(),
      httpOnly: true,
      maxAge: ACCESS_LIFETIME_MS,
    });
    response.cookie(REFRESH_COOKIE, tokens.refreshToken, {
      ...this.cookieOptions(),
      httpOnly: true,
      maxAge: REFRESH_LIFETIME_MS,
    });
    response.cookie(CSRF_COOKIE, tokens.csrfToken, {
      ...this.cookieOptions(),
      httpOnly: false,
      maxAge: REFRESH_LIFETIME_MS,
    });
  }

  private clearAuthCookies(response: Response) {
    for (const name of [ACCESS_COOKIE, REFRESH_COOKIE, CSRF_COOKIE]) {
      response.clearCookie(name, this.cookieOptions());
    }
  }

  private cookieOptions(): CookieOptions {
    const sameSite: 'lax' | 'none' =
      process.env.AUTH_COOKIE_SAME_SITE === 'none' ? 'none' : 'lax';
    return {
      secure: process.env.NODE_ENV === 'production' || sameSite === 'none',
      sameSite,
      path: '/',
    };
  }
}
