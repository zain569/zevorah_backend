import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { UnauthorizedException, ConflictException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { AdminService } from './admin.service.js';
import { Admin } from './entities/admin.entity.js';
import { AdminSession } from './entities/admin-session.entity.js';
import { AdminSetupState } from './entities/admin-setup-state.entity.js';

describe('AdminService', () => {
  let service: AdminService;
  let adminRepository: Record<string, ReturnType<typeof vi.fn>>;
  let sessionRepository: Record<string, ReturnType<typeof vi.fn>>;
  let setupStateRepository: Record<string, ReturnType<typeof vi.fn>>;
  let queryBuilder: Record<string, ReturnType<typeof vi.fn>>;
  let setupState: AdminSetupState;

  beforeEach(async () => {
    setupState = { id: 1, completedAt: null };
    queryBuilder = {
      addSelect: vi.fn().mockReturnThis(),
      setLock: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      getOne: vi.fn(),
    };
    adminRepository = {
      count: vi.fn().mockResolvedValue(0),
      create: vi.fn((input: Partial<Admin>) => ({
        ...input,
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
      save: vi.fn(async (admin: Admin) => admin),
      createQueryBuilder: vi.fn(() => queryBuilder),
    };
    sessionRepository = {
      save: vi.fn(async (session: AdminSession) => session),
      update: vi.fn().mockResolvedValue({ affected: 1 }),
    };
    setupStateRepository = {
      findOne: vi.fn().mockResolvedValue(setupState),
      save: vi.fn(async (state: AdminSetupState) => state),
    };

    const repositories = new Map<unknown, unknown>([
      [Admin, adminRepository],
      [AdminSession, sessionRepository],
      [AdminSetupState, setupStateRepository],
    ]);
    const transactionManager = {
      getRepository: vi.fn((entity: unknown) => repositories.get(entity)),
    };
    const dataSource = {
      transaction: vi.fn(
        (callback: (manager: typeof transactionManager) => Promise<unknown>) =>
          callback(transactionManager),
      ),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        AdminService,
        { provide: getRepositoryToken(AdminSession), useValue: sessionRepository },
        { provide: DataSource, useValue: dataSource },
        {
          provide: JwtService,
          useValue: { signAsync: vi.fn().mockResolvedValue('signed-token') },
        },
        {
          provide: ConfigService,
          useValue: { get: vi.fn().mockReturnValue('900') },
        },
      ],
    }).compile();

    service = moduleRef.get(AdminService);
  });

  it('creates a normalized initial admin with a bcrypt hash only once', async () => {
    const result = await service.setupInitialAdmin({
      email: ' ADMIN@example.com ',
      password: 'a strong admin password',
    });

    const savedAdmin = adminRepository.save.mock.calls[0][0] as Admin;
    expect(savedAdmin.email).toBe('admin@example.com');
    expect(await bcrypt.compare('a strong admin password', savedAdmin.passwordHash))
      .toBe(true);
    expect(result).not.toHaveProperty('passwordHash');
    expect(setupState.completedAt).toBeInstanceOf(Date);

    setupState.completedAt = new Date();
    await expect(
      service.setupInitialAdmin({
        email: 'second@example.com',
        password: 'another strong password',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('logs in with a valid password and rejects an incorrect password', async () => {
    const admin: Admin = {
      id: '00c304a7-6d60-4fed-9a65-e3b4df9a43f9',
      email: 'admin@example.com',
      passwordHash: await bcrypt.hash('a strong admin password', 4),
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    queryBuilder.getOne.mockResolvedValue(admin);

    const result = await service.login({
      email: 'ADMIN@example.com',
      password: 'a strong admin password',
    });

    expect(result.accessToken).toBe('signed-token');
    expect(result.admin).toEqual({
      id: admin.id,
      email: admin.email,
      createdAt: admin.createdAt,
      updatedAt: admin.updatedAt,
    });
    expect(result.admin).not.toHaveProperty('passwordHash');
    expect(sessionRepository.save).toHaveBeenCalledOnce();
    await expect(
      service.login({
        email: 'admin@example.com',
        password: 'an incorrect password',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('revokes the current session on logout', async () => {
    const principal = {
      adminId: '00c304a7-6d60-4fed-9a65-e3b4df9a43f9',
      sessionId: '4aaf3960-694a-4e31-80db-0be2cb0c79c1',
    };

    await expect(service.logout(principal)).resolves.toMatchObject({
      message: 'Logged out successfully',
    });
    expect(sessionRepository.update).toHaveBeenCalledOnce();
    expect(sessionRepository.update.mock.calls[0][0]).toMatchObject({
      jti: principal.sessionId,
      adminId: principal.adminId,
    });
  });

  it('changes the password, revokes sessions, and rejects the old password', async () => {
    const admin: Admin = {
      id: '00c304a7-6d60-4fed-9a65-e3b4df9a43f9',
      email: 'admin@example.com',
      passwordHash: await bcrypt.hash('current admin password', 4),
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    queryBuilder.getOne.mockResolvedValue(admin);

    await service.changePassword(
      { adminId: admin.id, sessionId: '4aaf3960-694a-4e31-80db-0be2cb0c79c1' },
      {
        currentPassword: 'current admin password',
        newPassword: 'new secure admin password',
      },
    );

    expect(
      await bcrypt.compare('new secure admin password', admin.passwordHash),
    ).toBe(true);
    expect(sessionRepository.update).toHaveBeenCalledOnce();
    await expect(
      service.login({
        email: admin.email,
        password: 'current admin password',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(
      service.login({
        email: admin.email,
        password: 'new secure admin password',
      }),
    ).resolves.toMatchObject({ accessToken: 'signed-token' });
  });
});
