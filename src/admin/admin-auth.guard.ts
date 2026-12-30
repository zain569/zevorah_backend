import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { isUUID } from 'class-validator';
import { IsNull, MoreThan, Repository } from 'typeorm';
import { Admin } from './entities/admin.entity.js';
import { AdminSession } from './entities/admin-session.entity.js';
import { AdminPrincipal } from './admin-auth.types.js';

interface AdminRequest {
  headers: {
    authorization?: string | string[];
  };
  admin?: AdminPrincipal;
}

interface AdminJwtClaims {
  sub?: unknown;
  jti?: unknown;
}

@Injectable()
export class AdminAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    @InjectRepository(Admin)
    private readonly adminRepository: Repository<Admin>,
    @InjectRepository(AdminSession)
    private readonly sessionRepository: Repository<AdminSession>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AdminRequest>();
    const authorization = request.headers.authorization;
    if (typeof authorization !== 'string') {
      throw new UnauthorizedException('Bearer token is required');
    }

    const [scheme, token, ...extra] = authorization.split(' ');
    if (scheme !== 'Bearer' || !token || extra.length > 0) {
      throw new UnauthorizedException('Bearer token is required');
    }

    let claims: AdminJwtClaims;
    try {
      claims = await this.jwtService.verifyAsync<AdminJwtClaims>(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }

    if (
      typeof claims.sub !== 'string' ||
      typeof claims.jti !== 'string' ||
      !isUUID(claims.sub) ||
      !isUUID(claims.jti)
    ) {
      throw new UnauthorizedException('Invalid access token');
    }

    const [admin, session] = await Promise.all([
      this.adminRepository.findOne({ where: { id: claims.sub } }),
      this.sessionRepository.findOne({
        where: {
          jti: claims.jti,
          adminId: claims.sub,
          revokedAt: IsNull(),
          expiresAt: MoreThan(new Date()),
        },
      }),
    ]);

    if (!admin || !session) {
      throw new UnauthorizedException('Access token is no longer valid');
    }

    request.admin = { adminId: admin.id, sessionId: session.jti };
    return true;
  }
}
