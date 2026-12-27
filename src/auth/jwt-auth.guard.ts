import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import type { UserRole } from '../users/entities/user.entity.js';
import { UsersService } from '../users/users.service.js';
import { getCookie } from './cookie.util.js';

interface AccessPayload {
  sub: string;
  tokenVersion: number;
  jti: string;
}

export interface AuthenticatedRequest extends Request {
  user: {
    sub: string;
    role: UserRole;
    tokenVersion: number;
  };
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = this.getAccessToken(request);
    if (!token) {
      throw new UnauthorizedException('Authentication required');
    }

    let payload: AccessPayload;
    try {
      payload = await this.jwtService.verifyAsync<AccessPayload>(token, {
        algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedException(
        'Invalid or expired authentication token',
      );
    }

    if (
      !payload ||
      typeof payload !== 'object' ||
      typeof payload.sub !== 'string' ||
      !Number.isInteger(payload.tokenVersion) ||
      typeof payload.jti !== 'string'
    ) {
      throw new UnauthorizedException('Invalid authentication token');
    }

    const user = await this.usersService.findAuthUser(payload.sub);
    if (
      !user ||
      user.accountStatus !== 'ACTIVE' ||
      !user.emailVerified ||
      (user.role !== 'CUSTOMER' && user.role !== 'ADMIN') ||
      user.tokenVersion !== payload.tokenVersion
    ) {
      throw new UnauthorizedException(
        'Invalid or expired authentication token',
      );
    }

    request.user = {
      sub: user.id,
      role: user.role,
      tokenVersion: user.tokenVersion,
    };
    return true;
  }

  private getAccessToken(request: Request): string | undefined {
    const authorization = request.headers.authorization;
    if (authorization?.startsWith('Bearer ')) {
      return authorization.slice('Bearer '.length);
    }
    return getCookie(request, 'access_token');
  }
}
