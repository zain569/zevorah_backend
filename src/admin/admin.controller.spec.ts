import { Test } from '@nestjs/testing';
import {
  ConflictException,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AdminService } from './admin.service.js';
import { AdminController } from './admin.controller.js';
import { AdminAuthGuard } from './admin-auth.guard.js';
import { AdminSetupKeyGuard } from './admin-setup-key.guard.js';
import type { AdminPrincipal } from './admin-auth.types.js';
import { Admin } from './entities/admin.entity.js';
import { AdminSession } from './entities/admin-session.entity.js';
import request from 'supertest';

describe('AdminController API', () => {
  let app: INestApplication;
  let adminService: Record<string, ReturnType<typeof vi.fn>>;
  let accessToken: string;
  const setupKey = 'test-setup-key';
  const secret = 'controller-test-secret-that-is-long-enough-123456';
  const principal: AdminPrincipal = {
    adminId: '00c304a7-6d60-4fed-9a65-e3b4df9a43f9',
    sessionId: '4aaf3960-694a-4e31-80db-0be2cb0c79c1',
  };

  beforeEach(async () => {
    const jwtService = new JwtService({ secret });
    accessToken = await jwtService.signAsync(
      { sub: principal.adminId, jti: principal.sessionId },
      { expiresIn: 900 },
    );
    adminService = {
      setupInitialAdmin: vi.fn().mockResolvedValue({
        id: principal.adminId,
        email: 'admin@example.com',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }),
      login: vi.fn().mockResolvedValue({
        accessToken: 'access-token',
        tokenType: 'Bearer',
        expiresIn: 900,
        admin: { id: principal.adminId, email: 'admin@example.com' },
      }),
      logout: vi.fn().mockResolvedValue({ message: 'Logged out successfully' }),
      changePassword: vi
        .fn()
        .mockResolvedValue({ message: 'Sign in again with the new password.' }),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [AdminController],
      providers: [
        { provide: AdminService, useValue: adminService },
        AdminSetupKeyGuard,
        AdminAuthGuard,
        {
          provide: ConfigService,
          useValue: { get: vi.fn().mockReturnValue(setupKey) },
        },
        { provide: JwtService, useValue: jwtService },
        {
          provide: getRepositoryToken(Admin),
          useValue: {
            findOne: vi.fn().mockResolvedValue({
              id: principal.adminId,
              email: 'admin@example.com',
            }),
          },
        },
        {
          provide: getRepositoryToken(AdminSession),
          useValue: {
            findOne: vi.fn().mockResolvedValue({
              jti: principal.sessionId,
              adminId: principal.adminId,
              expiresAt: new Date(Date.now() + 900_000),
              revokedAt: null,
            }),
          },
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('creates the initial admin without returning a password hash', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/admin/setup')
      .set('x-admin-setup-key', setupKey)
      .send({ email: 'admin@example.com', password: 'a strong admin password' })
      .expect(201);

    expect(response.body).not.toHaveProperty('passwordHash');
    expect(adminService.setupInitialAdmin).toHaveBeenCalledOnce();
  });

  it('rejects a second setup attempt and validates setup input', async () => {
    adminService.setupInitialAdmin.mockRejectedValue(
      new ConflictException('Initial admin setup has already been completed'),
    );
    await request(app.getHttpServer())
      .post('/api/admin/setup')
      .set('x-admin-setup-key', setupKey)
      .send({ email: 'second@example.com', password: 'another strong password' })
      .expect(409);

    await request(app.getHttpServer())
      .post('/api/admin/setup')
      .set('x-admin-setup-key', setupKey)
      .send({ email: 'not-an-email', password: 'a strong admin password' })
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/admin/setup')
      .set('x-admin-setup-key', setupKey)
      .send({ email: 'admin@example.com' })
      .expect(400);
  });

  it('validates login fields and returns a safe login response', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/admin/login')
      .send({ email: 'admin@example.com', password: 'a strong admin password' })
      .expect(200);

    expect(response.body.accessToken).toBe('access-token');
    expect(response.body.admin).not.toHaveProperty('passwordHash');
    await request(app.getHttpServer())
      .post('/api/admin/login')
      .send({ email: 'invalid', password: 'a strong admin password' })
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/admin/login')
      .send({})
      .expect(400);
  });

  it('protects logout and password change, passing the authenticated principal', async () => {
    await request(app.getHttpServer())
      .post('/api/admin/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(adminService.logout).toHaveBeenCalledWith(principal);

    await request(app.getHttpServer())
      .patch('/api/admin/change-password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        currentPassword: 'a strong admin password',
        newPassword: 'a different admin password',
      })
      .expect(200);
    expect(adminService.changePassword).toHaveBeenCalledWith(
      principal,
      expect.objectContaining({ currentPassword: 'a strong admin password' }),
    );
    await request(app.getHttpServer())
      .patch('/api/admin/change-password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({})
      .expect(400);
  });

  it('returns unauthorized when the service rejects login credentials', async () => {
    adminService.login.mockRejectedValue(
      new UnauthorizedException('Invalid email or password'),
    );
    await request(app.getHttpServer())
      .post('/api/admin/login')
      .send({ email: 'admin@example.com', password: 'wrong password' })
      .expect(401);
  });
});
