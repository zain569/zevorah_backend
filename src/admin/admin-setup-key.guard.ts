import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, timingSafeEqual } from 'node:crypto';

interface SetupRequest {
  headers: {
    'x-admin-setup-key'?: string | string[];
  };
}

@Injectable()
export class AdminSetupKeyGuard implements CanActivate {
  constructor(private readonly configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const expectedKey = this.configService
      .get<string>('ADMIN_SETUP_KEY')
      ?.trim();
    if (!expectedKey) {
      throw new ServiceUnavailableException(
        'Initial admin setup is not configured',
      );
    }

    const request = context.switchToHttp().getRequest<SetupRequest>();
    const header = request.headers['x-admin-setup-key'];
    const suppliedKey = typeof header === 'string' ? header : '';
    const expectedDigest = createHash('sha256').update(expectedKey).digest();
    const suppliedDigest = createHash('sha256').update(suppliedKey).digest();

    if (!suppliedKey || !timingSafeEqual(expectedDigest, suppliedDigest)) {
      throw new UnauthorizedException('Invalid admin setup key');
    }

    return true;
  }
}
