import { Test } from '@nestjs/testing';
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AdminAuthGuard } from './admin-auth.guard.js';
import { Admin } from './entities/admin.entity.js';
import { AdminSession } from './entities/admin-session.entity.js';

describe('AdminAuthGuard', () => {
  const secret = 'unit-test-secret-that-is-long-enough-123456';

  async function createGuard(jwtService: JwtService) {
    const adminRepository = { findOne: vi.fn() };
    const sessionRepository = { findOne: vi.fn() };
    const moduleRef = await Test.createTestingModule({
      providers: [
        AdminAuthGuard,
        { provide: JwtService, useValue: jwtService },
        { provide: getRepositoryToken(Admin), useValue: adminRepository },
        {
          provide: getRepositoryToken(AdminSession),
          useValue: sessionRepository,
        },
      ],
    }).compile();

    return {
      guard: moduleRef.get(AdminAuthGuard),
      adminRepository,
      sessionRepository,
    };
  }

  function executionContext(authorization?: string): ExecutionContext {
    const request = { headers: { authorization } };
    return {
      switchToHttp: () => ({ getRequest: () => request }),
    } as ExecutionContext;
  }

  it('rejects requests without a bearer token', async () => {
    const { guard } = await createGuard(new JwtService({ secret }));
    await expect(guard.canActivate(executionContext())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects an actually expired signed JWT', async () => {
    const jwtService = new JwtService({ secret });
    const expiredToken = await jwtService.signAsync(
      {
        sub: '00c304a7-6d60-4fed-9a65-e3b4df9a43f9',
        jti: '4aaf3960-694a-4e31-80db-0be2cb0c79c1',
      },
      { expiresIn: -1 },
    );
    const { guard } = await createGuard(jwtService);

    await expect(
      guard.canActivate(executionContext(`Bearer ${expiredToken}`)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('accepts a valid token only when its admin and session still exist', async () => {
    const adminId = '00c304a7-6d60-4fed-9a65-e3b4df9a43f9';
    const sessionId = '4aaf3960-694a-4e31-80db-0be2cb0c79c1';
    const jwtService = new JwtService({ secret });
    const token = await jwtService.signAsync(
      { sub: adminId, jti: sessionId },
      { expiresIn: 60 },
    );
    const { guard, adminRepository, sessionRepository } =
      await createGuard(jwtService);
    adminRepository.findOne.mockResolvedValue({ id: adminId });
    sessionRepository.findOne.mockResolvedValue({
      jti: sessionId,
      adminId,
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
    });
    const context = executionContext(`Bearer ${token}`);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(
      (context.switchToHttp().getRequest() as { admin?: unknown }).admin,
    ).toEqual({ adminId, sessionId });
  });

  it('rejects a validly signed token after its session is revoked', async () => {
    const adminId = '00c304a7-6d60-4fed-9a65-e3b4df9a43f9';
    const sessionId = '4aaf3960-694a-4e31-80db-0be2cb0c79c1';
    const jwtService = new JwtService({ secret });
    const token = await jwtService.signAsync(
      { sub: adminId, jti: sessionId },
      { expiresIn: 60 },
    );
    const { guard, adminRepository, sessionRepository } =
      await createGuard(jwtService);
    adminRepository.findOne.mockResolvedValue({ id: adminId });
    sessionRepository.findOne.mockResolvedValue(null);

    await expect(
      guard.canActivate(executionContext(`Bearer ${token}`)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
