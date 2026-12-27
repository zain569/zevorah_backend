import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';

describe('JwtAuthGuard', () => {
  const validClaims = {
    sub: 'user-id',
    tokenVersion: 2,
    jti: 'token-id',
  };
  const activeUser = {
    id: 'user-id',
    role: 'CUSTOMER',
    accountStatus: 'ACTIVE',
    emailVerified: true,
    tokenVersion: 2,
  };

  it('accepts a valid cookie token and uses the current database role', async () => {
    const request = {
      headers: { cookie: 'access_token=signed-access-token' },
      method: 'GET',
    };
    const jwtService = {
      verifyAsync: vi.fn().mockResolvedValue(validClaims),
    };
    const usersService = {
      findAuthUser: vi.fn().mockResolvedValue({ ...activeUser, role: 'ADMIN' }),
    };
    const guard = new JwtAuthGuard(
      jwtService as unknown as JwtService,
      usersService as unknown as UsersService,
    );
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as ExecutionContext;

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request).toHaveProperty('user.role', 'ADMIN');
  });

  it('rejects tokens for suspended accounts', async () => {
    const request = {
      headers: { authorization: 'Bearer signed-access-token' },
      method: 'GET',
    };
    const guard = new JwtAuthGuard(
      {
        verifyAsync: vi.fn().mockResolvedValue(validClaims),
      } as unknown as JwtService,
      {
        findAuthUser: vi
          .fn()
          .mockResolvedValue({ ...activeUser, accountStatus: 'SUSPENDED' }),
      } as unknown as UsersService,
    );
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as ExecutionContext;

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
