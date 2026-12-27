import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import bcrypt from 'bcryptjs';
import { createHmac } from 'node:crypto';
import { EmailService } from '../email/email.service.js';
import { UsersService } from '../users/users.service.js';
import { User } from '../users/entities/user.entity.js';
import { EmailVerificationToken } from './entities/email-verification-token.entity.js';
import { PasswordResetOtp } from './entities/password-reset-otp.entity.js';
import { RefreshSession } from './entities/refresh-session.entity.js';
import { AuthService } from './auth.service.js';

describe('AuthService', () => {
  let service: AuthService;
  let usersService: Record<string, ReturnType<typeof vi.fn>>;
  let emailService: Record<string, ReturnType<typeof vi.fn>>;
  let jwtService: Record<string, ReturnType<typeof vi.fn>>;
  let refreshSessions: Record<string, ReturnType<typeof vi.fn>>;
  let emailVerifications: Record<string, ReturnType<typeof vi.fn>>;
  let resetOtps: Record<string, ReturnType<typeof vi.fn>>;
  let userRepository: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(async () => {
    usersService = {
      create: vi.fn(),
      findByEmail: vi.fn(),
      getProfile: vi.fn(),
      emailExists: vi.fn(),
    };
    emailService = {
      sendWelcomeEmail: vi.fn().mockResolvedValue(true),
      sendEmailVerification: vi.fn().mockResolvedValue(true),
      sendPasswordResetOtp: vi.fn().mockResolvedValue(true),
      sendPasswordChanged: vi.fn().mockResolvedValue(true),
    };
    jwtService = {
      signAsync: vi
        .fn()
        .mockImplementation((_payload, options) =>
          Promise.resolve(options?.secret ? 'refresh-token' : 'access-token'),
        ),
      verifyAsync: vi.fn(),
    };
    refreshSessions = {
      create: vi.fn((input) => input),
      save: vi.fn(async (input) => input),
      update: vi.fn(),
    };
    const refreshQueryBuilder = {
      update: vi.fn(),
      set: vi.fn(),
      where: vi.fn(),
      execute: vi.fn().mockResolvedValue({ affected: 1 }),
    };
    refreshQueryBuilder.update.mockReturnValue(refreshQueryBuilder);
    refreshQueryBuilder.set.mockReturnValue(refreshQueryBuilder);
    refreshQueryBuilder.where.mockReturnValue(refreshQueryBuilder);
    refreshSessions.createQueryBuilder = vi.fn(() => refreshQueryBuilder);

    resetOtps = {
      create: vi.fn((input) => input),
      save: vi.fn(async (input) => input),
      findOne: vi.fn(),
      update: vi.fn(),
    };
    emailVerifications = {
      create: vi.fn((input) => input),
      save: vi.fn(async (input) => input),
      update: vi.fn(),
    };
    const userQueryBuilder = {
      where: vi.fn(),
      getOne: vi.fn(),
    };
    userQueryBuilder.where.mockReturnValue(userQueryBuilder);
    userRepository = {
      findOne: vi.fn(),
      createQueryBuilder: vi.fn(() => userQueryBuilder),
    };

    const repositories = new Map([
      [User, userRepository],
      [RefreshSession, refreshSessions],
      [PasswordResetOtp, resetOtps],
      [EmailVerificationToken, emailVerifications],
    ]);
    const manager = {
      getRepository: vi.fn((entity: unknown) =>
        repositories.get(entity as never),
      ),
    };
    const dataSource = {
      transaction: vi.fn((callback) => callback(manager)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: usersService },
        { provide: EmailService, useValue: emailService },
        { provide: JwtService, useValue: jwtService },
        {
          provide: ConfigService,
          useValue: {
            get: vi.fn().mockReturnValue('http://localhost:5173'),
            getOrThrow: vi.fn().mockReturnValue('a'.repeat(64)),
          },
        },
        { provide: DataSource, useValue: dataSource },
        {
          provide: getRepositoryToken(RefreshSession),
          useValue: refreshSessions,
        },
        {
          provide: getRepositoryToken(PasswordResetOtp),
          useValue: resetOtps,
        },
        {
          provide: getRepositoryToken(EmailVerificationToken),
          useValue: emailVerifications,
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('stores a bcrypt hash and does not fail registration when email fails', async () => {
    const user = {
      id: 'user-id',
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@example.com',
      password: '',
      role: 'CUSTOMER',
      accountStatus: 'ACTIVE',
      emailVerified: false,
      passwordChangedAt: null,
      tokenVersion: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    usersService.create.mockImplementation(async (input) => ({
      ...user,
      ...input,
    }));
    emailService.sendWelcomeEmail.mockResolvedValue(false);

    const result = await service.register({
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: ' ADA@example.com ',
      password: 'a long secure password',
      confirmPassword: 'a long secure password',
    });

    const saved = usersService.create.mock.calls[0][0];
    expect(saved.email).toBe('ada@example.com');
    expect(saved.password).toMatch(/^\$2[aby]\$/);
    expect(await bcrypt.compare('a long secure password', saved.password)).toBe(
      true,
    );
    expect(result.user).not.toHaveProperty('password');
    expect(result.emailSent).toBe(false);
    expect(result.verificationRequired).toBe(true);
    expect(emailService.sendWelcomeEmail).toHaveBeenCalledOnce();
    expect(emailService.sendEmailVerification).toHaveBeenCalledOnce();
  });

  it('issues a short-lived access token and stores a hashed refresh token', async () => {
    const user = {
      id: 'user-id',
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@example.com',
      password: await bcrypt.hash('correct horse battery staple', 4),
      role: 'CUSTOMER',
      accountStatus: 'ACTIVE',
      emailVerified: true,
      passwordChangedAt: null,
      tokenVersion: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    usersService.findByEmail.mockResolvedValue(user);

    const result = await service.login(
      'ADA@example.com',
      'correct horse battery staple',
    );

    expect(result.accessToken).toBe('access-token');
    expect(result.refreshToken).toBe('refresh-token');
    expect(result.csrfToken).toBeTruthy();
    expect(jwtService.signAsync).toHaveBeenCalledTimes(2);
    expect(jwtService.signAsync.mock.calls[1][1]).toMatchObject({
      expiresIn: '7d',
      algorithm: 'HS256',
    });
    expect(refreshSessions.save).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-id',
        tokenHash: expect.not.stringContaining('refresh-token'),
      }),
    );
  });

  it('uses the same generic response for an unknown account', async () => {
    usersService.findByEmail.mockResolvedValue(null);

    await expect(
      service.login('missing@example.com', 'a long secure password'),
    ).rejects.toThrow(new UnauthorizedException('Invalid email or password'));
  });

  it('rotates a refresh token only once and saves the next session', async () => {
    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-id',
      tokenVersion: 0,
      jti: 'old-token-id',
    });
    userRepository.findOne.mockResolvedValue({
      id: 'user-id',
      role: 'CUSTOMER',
      accountStatus: 'ACTIVE',
      emailVerified: true,
      tokenVersion: 0,
    });

    const tokens = await service.refresh('old-refresh-token');

    expect(tokens.refreshToken).toBe('refresh-token');
    expect(refreshSessions.createQueryBuilder).toHaveBeenCalledOnce();
    expect(refreshSessions.save).toHaveBeenCalledOnce();
    expect(refreshSessions.save.mock.calls[0][0].tokenHash).not.toBe(
      'old-refresh-token',
    );
    expect(jwtService.verifyAsync).toHaveBeenCalledWith(
      'old-refresh-token',
      expect.objectContaining({ algorithms: ['HS256'] }),
    );
  });

  it('limits OTP verification attempts and consumes the code on the final failure', async () => {
    userRepository.createQueryBuilder.mockReturnValue({
      where: vi.fn().mockReturnThis(),
      getOne: vi.fn().mockResolvedValue({
        id: 'user-id',
        email: 'ada@example.com',
        accountStatus: 'ACTIVE',
      }),
    });
    resetOtps.findOne.mockResolvedValue({
      id: 'otp-id',
      attempts: 4,
      otpHash: '0'.repeat(64),
      verifiedAt: null,
      usedAt: null,
    });

    await expect(
      service.verifyResetOtp('ada@example.com', '123456'),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(resetOtps.update).toHaveBeenCalledWith(
      { id: 'otp-id' },
      expect.objectContaining({ attempts: 5, usedAt: expect.any(Date) }),
    );
  });

  it('stores only an HMAC of a requested password-reset OTP', async () => {
    usersService.findByEmail.mockResolvedValue({
      id: 'user-id',
      email: 'ada@example.com',
      firstName: 'Ada',
      emailVerified: true,
      accountStatus: 'ACTIVE',
    });
    resetOtps.findOne.mockResolvedValue(null);

    await service.requestPasswordReset('ada@example.com');

    const savedOtp = resetOtps.save.mock.calls[0][0];
    expect(savedOtp.otpHash).toMatch(/^[a-f0-9]{64}$/);
    expect(savedOtp).not.toHaveProperty('otp');
    expect(savedOtp.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(emailService.sendPasswordResetOtp).toHaveBeenCalledOnce();
    const sentOtp = emailService.sendPasswordResetOtp.mock.calls[0][2];
    expect(savedOtp.otpHash).toBe(
      createHmac(
        'sha256',
        createHmac('sha256', 'a'.repeat(64))
          .update('zevorah:password-reset-otp:v1')
          .digest(),
      )
        .update(`ada@example.com:${sentOtp}`)
        .digest('hex'),
    );
  });
});
