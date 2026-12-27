import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import { getCookie } from './cookie.util.js';

const REQUIRE_CSRF = 'requireCsrf';

export const RequireCsrf = () => SetMetadata(REQUIRE_CSRF, true);

@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      return true;
    }

    const csrfRequired = this.reflector.getAllAndOverride<boolean>(
      REQUIRE_CSRF,
      [context.getHandler(), context.getClass()],
    );
    if (
      !csrfRequired &&
      !getCookie(request, 'access_token') &&
      !getCookie(request, 'refresh_token')
    ) {
      return true;
    }

    const cookieToken = getCookie(request, 'csrf_token');
    const headerToken = request.headers['x-csrf-token'];
    if (
      typeof cookieToken !== 'string' ||
      typeof headerToken !== 'string' ||
      !this.safeEqual(cookieToken, headerToken)
    ) {
      throw new ForbiddenException('CSRF token missing or invalid');
    }
    return true;
  }

  private safeEqual(left: string, right: string): boolean {
    const leftBuffer = Buffer.from(left);
    const rightBuffer = Buffer.from(right);
    return (
      leftBuffer.length === rightBuffer.length &&
      timingSafeEqual(leftBuffer, rightBuffer)
    );
  }
}
