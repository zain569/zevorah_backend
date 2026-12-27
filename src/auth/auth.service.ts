import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import bcrypt from 'bcryptjs';
import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import {
  DataSource,
  EntityManager,
  IsNull,
  MoreThan,
  Repository,
} from 'typeorm';
import { EmailService } from '../email/email.service.js';
import { CreateUserDto } from '../users/dto/create-user.dto.js';
import { PublicUser, UsersService } from '../users/users.service.js';
import { EmailVerificationToken } from './entities/email-verification-token.entity.js';
import { PasswordResetOtp } from './entities/password-reset-otp.entity.js';
import { RefreshSession } from './entities/refresh-session.entity.js';
import {
  ChangePasswordDto,
  ResetPasswordDto,
} from './dto/reset-password.dto.js';
import { User } from '../users/entities/user.entity.js';

const BCRYPT_ROUNDS = 12;
const REFRESH_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
const RESET_OTP_LIFETIME_MS = 5 * 60 * 1000;
const RESET_OTP_COOLDOWN_MS = 60 * 1000;
const MAX_RESET_OTP_ATTEMPTS = 5;
const EMAIL_VERIFICATION_LIFETIME_MS = 24 * 60 * 60 * 1000;

interface TokenClaims {
  sub: string;
  tokenVersion: number;
  jti: string;
}

interface TokenPair {
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly emailService: EmailService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly dataSource: DataSource,
    @InjectRepository(RefreshSession)
    private readonly refreshSessionRepository: Repository<RefreshSession>,
    @InjectRepository(PasswordResetOtp)
    private readonly passwordResetOtpRepository: Repository<PasswordResetOtp>,
    @InjectRepository(EmailVerificationToken)
    private readonly emailVerificationRepository: Repository<EmailVerificationToken>,
  ) {}

  async register(input: CreateUserDto) {
    const email = this.normalizeEmail(input.email);
    if (await this.usersService.findByEmail(email)) {
      throw new ConflictException('Email already registered');
    }

    const password = await this.hashPassword(input.password);
    const user = await this.usersService.create({
      firstName: input.firstName,
      lastName: input.lastName,
      email,
      password,
    });

    const verification = await this.createEmailVerification(
      user.id,
      email,
      'REGISTRATION',
    );
    const [welcomeSent, verificationSent] = await Promise.all([
      this.emailService.sendWelcomeEmail(user.firstName, user.email),
      this.sendVerificationEmail(user.firstName, email, verification.rawToken),
    ]);

    return {
      user: this.toPublicUser(user),
      emailSent: welcomeSent && verificationSent,
      verificationRequired: true,
    };
  }

  async login(emailInput: string, password: string) {
    if (Buffer.byteLength(password, 'utf8') > 72) {
      throw new UnauthorizedException('Invalid email or password');
    }
    const user = await this.usersService.findByEmail(
      this.normalizeEmail(emailInput),
    );
    if (!user) {
      await this.hashPassword(password);
      throw new UnauthorizedException('Invalid email or password');
    }

    const matches = await this.comparePassword(password, user.password);
    if (!matches || user.accountStatus !== 'ACTIVE' || !user.emailVerified) {
      throw new UnauthorizedException('Invalid email or password');
    }

    return {
      user: this.toPublicUser(user),
      ...(await this.issueTokenPair(user)),
    };
  }

  async refresh(refreshToken: string | undefined): Promise<TokenPair> {
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token is required');
    }

    let claims: TokenClaims;
    try {
      claims = await this.jwtService.verifyAsync<TokenClaims>(refreshToken, {
        secret: this.refreshSecret,
        algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
    if (
      !claims ||
      typeof claims !== 'object' ||
      typeof claims.sub !== 'string' ||
      !Number.isInteger(claims.tokenVersion) ||
      typeof claims.jti !== 'string'
    ) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    return this.dataSource.transaction(async (manager) => {
      const users = manager.getRepository(User);
      const user = await users.findOne({
        where: { id: claims.sub },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        !user ||
        user.accountStatus !== 'ACTIVE' ||
        !user.emailVerified ||
        user.tokenVersion !== claims.tokenVersion
      ) {
        throw new UnauthorizedException('Invalid or expired refresh token');
      }

      const tokenHash = this.hashToken(refreshToken);
      const now = new Date();
      const updated = await manager
        .getRepository(RefreshSession)
        .createQueryBuilder()
        .update()
        .set({ revokedAt: now })
        .where(
          '"tokenHash" = :tokenHash AND "revokedAt" IS NULL AND "expiresAt" > :now',
          { tokenHash, now },
        )
        .execute();
      if (updated.affected !== 1) {
        throw new UnauthorizedException('Invalid or expired refresh token');
      }

      return this.issueTokenPair(user, manager);
    });
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) {
      return;
    }
    await this.refreshSessionRepository.update(
      { tokenHash: this.hashToken(refreshToken), revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  async me(userId: string): Promise<PublicUser> {
    return this.usersService.getProfile(userId);
  }

  async verifyEmail(rawToken: string): Promise<PublicUser> {
    const tokenHash = this.hashToken(rawToken);
    const now = new Date();

    const user = await this.dataSource.transaction(async (manager) => {
      const verifications = manager.getRepository(EmailVerificationToken);
      const verification = await verifications.findOne({
        where: {
          tokenHash,
          usedAt: IsNull(),
          expiresAt: MoreThan(now),
        },
        lock: { mode: 'pessimistic_write' },
      });
      if (!verification) {
        throw new BadRequestException(
          'Verification link is invalid or expired',
        );
      }

      const users = manager.getRepository(User);
      const targetUser = await users.findOne({
        where: { id: verification.userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!targetUser || targetUser.accountStatus !== 'ACTIVE') {
        throw new BadRequestException(
          'Verification link is invalid or expired',
        );
      }

      if (verification.purpose === 'EMAIL_CHANGE') {
        const duplicate = await users
          .createQueryBuilder('user')
          .withDeleted()
          .where('LOWER(user.email) = :email', {
            email: verification.pendingEmail,
          })
          .andWhere('user.id <> :id', { id: targetUser.id })
          .getOne();
        if (duplicate) {
          throw new ConflictException('Email already registered');
        }
        targetUser.email = verification.pendingEmail;
      }

      targetUser.emailVerified = true;
      await users.save(targetUser);
      verification.usedAt = now;
      await verifications.save(verification);
      return targetUser;
    });

    return this.toPublicUser(user);
  }

  async resendEmailVerification(emailInput: string): Promise<void> {
    const user = await this.usersService.findByEmail(
      this.normalizeEmail(emailInput),
    );
    if (!user || user.emailVerified || user.accountStatus !== 'ACTIVE') {
      return;
    }
    const verification = await this.createEmailVerification(
      user.id,
      user.email,
      'REGISTRATION',
    );
    await this.sendVerificationEmail(
      user.firstName,
      user.email,
      verification.rawToken,
    );
  }

  async requestPasswordReset(emailInput: string): Promise<void> {
    const user = await this.usersService.findByEmail(
      this.normalizeEmail(emailInput),
    );
    if (!user || !user.emailVerified || user.accountStatus !== 'ACTIVE') {
      return;
    }

    const latestOtp = await this.passwordResetOtpRepository.findOne({
      where: { userId: user.id },
      order: { createdAt: 'DESC' },
    });
    const now = new Date();
    if (
      latestOtp &&
      now.getTime() - latestOtp.createdAt.getTime() < RESET_OTP_COOLDOWN_MS
    ) {
      return;
    }

    await this.passwordResetOtpRepository.update(
      { userId: user.id, usedAt: IsNull() },
      { usedAt: now },
    );
    const otp = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const record = this.passwordResetOtpRepository.create({
      userId: user.id,
      otpHash: this.hashOtp(otp, user.email),
      expiresAt: new Date(now.getTime() + RESET_OTP_LIFETIME_MS),
      attempts: 0,
      verifiedAt: null,
      usedAt: null,
      resetTokenHash: null,
    });
    await this.passwordResetOtpRepository.save(record);
    await this.emailService.sendPasswordResetOtp(
      user.email,
      user.firstName,
      otp,
    );
  }

  async verifyResetOtp(emailInput: string, otp: string): Promise<string> {
    const email = this.normalizeEmail(emailInput);
    const resetToken = randomBytes(32).toString('base64url');
    const result = await this.dataSource.transaction(async (manager) => {
      const users = manager.getRepository(User);
      const user = await users
        .createQueryBuilder('user')
        .where('LOWER(user.email) = :email', { email })
        .getOne();
      if (!user || user.accountStatus !== 'ACTIVE') {
        return false;
      }

      const otpRepository = manager.getRepository(PasswordResetOtp);
      const record = await otpRepository.findOne({
        where: {
          userId: user.id,
          usedAt: IsNull(),
          expiresAt: MoreThan(new Date()),
        },
        order: { createdAt: 'DESC' },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        !record ||
        record.attempts >= MAX_RESET_OTP_ATTEMPTS ||
        record.verifiedAt
      ) {
        return false;
      }

      if (!this.safeEqualHex(record.otpHash, this.hashOtp(otp, user.email))) {
        const attempts = record.attempts + 1;
        await otpRepository.update(
          { id: record.id },
          {
            attempts,
            ...(attempts >= MAX_RESET_OTP_ATTEMPTS
              ? { usedAt: new Date() }
              : {}),
          },
        );
        return false;
      }

      record.verifiedAt = new Date();
      record.resetTokenHash = this.hashToken(resetToken);
      await otpRepository.save(record);
      return true;
    });

    if (!result) {
      throw new BadRequestException('Reset code is invalid or expired');
    }
    return resetToken;
  }

  async resetPassword(input: ResetPasswordDto): Promise<boolean> {
    const email = this.normalizeEmail(input.email);
    const now = new Date();

    const user = await this.dataSource.transaction(async (manager) => {
      const users = manager.getRepository(User);
      const targetUser = await users
        .createQueryBuilder('user')
        .addSelect('user.password')
        .where('LOWER(user.email) = :email', { email })
        .setLock('pessimistic_write')
        .getOne();
      if (!targetUser || targetUser.accountStatus !== 'ACTIVE') {
        throw new BadRequestException(
          'Reset authorization is invalid or expired',
        );
      }

      const otpRepository = manager.getRepository(PasswordResetOtp);
      const record = await otpRepository.findOne({
        where: {
          userId: targetUser.id,
          resetTokenHash: this.hashToken(input.resetToken),
          usedAt: IsNull(),
          expiresAt: MoreThan(now),
        },
        lock: { mode: 'pessimistic_write' },
      });
      if (!record?.verifiedAt) {
        throw new BadRequestException(
          'Reset authorization is invalid or expired',
        );
      }

      targetUser.password = await this.hashPassword(input.newPassword);
      targetUser.passwordChangedAt = now;
      targetUser.tokenVersion += 1;
      await users.save(targetUser);
      record.usedAt = now;
      record.resetTokenHash = null;
      await otpRepository.save(record);
      await manager
        .getRepository(RefreshSession)
        .update(
          { userId: targetUser.id, revokedAt: IsNull() },
          { revokedAt: now },
        );
      return targetUser;
    });

    return this.emailService.sendPasswordChanged(user.email, user.firstName);
  }

  async changePassword(
    userId: string,
    input: ChangePasswordDto,
  ): Promise<boolean> {
    const now = new Date();
    const user = await this.dataSource.transaction(async (manager) => {
      const users = manager.getRepository(User);
      const currentUser = await users
        .createQueryBuilder('user')
        .addSelect('user.password')
        .where('user.id = :id', { id: userId })
        .setLock('pessimistic_write')
        .getOne();
      if (
        !currentUser ||
        currentUser.accountStatus !== 'ACTIVE' ||
        !currentUser.emailVerified
      ) {
        throw new UnauthorizedException('Authentication required');
      }
      if (
        !(await this.comparePassword(
          input.currentPassword,
          currentUser.password,
        ))
      ) {
        throw new UnauthorizedException('Current password is incorrect');
      }
      if (await this.comparePassword(input.newPassword, currentUser.password)) {
        throw new BadRequestException('New password must be different');
      }

      currentUser.password = await this.hashPassword(input.newPassword);
      currentUser.passwordChangedAt = now;
      currentUser.tokenVersion += 1;
      await users.save(currentUser);
      await manager
        .getRepository(RefreshSession)
        .update({ userId, revokedAt: IsNull() }, { revokedAt: now });
      return currentUser;
    });

    return this.emailService.sendPasswordChanged(user.email, user.firstName);
  }

  private async createEmailVerification(
    userId: string,
    pendingEmail: string,
    purpose: 'REGISTRATION' | 'EMAIL_CHANGE',
  ) {
    await this.emailVerificationRepository.update(
      { userId, purpose, usedAt: IsNull() },
      { usedAt: new Date() },
    );

    const rawToken = randomBytes(32).toString('base64url');
    const record = this.emailVerificationRepository.create({
      userId,
      pendingEmail,
      purpose,
      tokenHash: this.hashToken(rawToken),
      expiresAt: new Date(Date.now() + EMAIL_VERIFICATION_LIFETIME_MS),
      usedAt: null,
    });
    await this.emailVerificationRepository.save(record);
    return { rawToken };
  }

  private async sendVerificationEmail(
    firstName: string,
    email: string,
    rawToken: string,
  ): Promise<boolean> {
    const frontendUrl =
      this.configService.get<string>('FRONTEND_URL') ?? 'http://localhost:5173';
    const verificationUrl = new URL('/verify-email', frontendUrl);
    verificationUrl.searchParams.set('token', rawToken);
    return this.emailService.sendEmailVerification(
      email,
      firstName,
      verificationUrl.toString(),
    );
  }

  private async issueTokenPair(
    user: Pick<User, 'id' | 'tokenVersion'>,
    manager?: EntityManager,
  ): Promise<TokenPair> {
    const accessToken = await this.jwtService.signAsync({
      sub: user.id,
      tokenVersion: user.tokenVersion,
      jti: randomUUID(),
    });
    const refreshToken = await this.jwtService.signAsync(
      {
        sub: user.id,
        tokenVersion: user.tokenVersion,
        jti: randomUUID(),
      },
      {
        secret: this.refreshSecret,
        expiresIn: '7d',
        algorithm: 'HS256',
      },
    );
    const sessions =
      manager?.getRepository(RefreshSession) ?? this.refreshSessionRepository;
    const session = sessions.create({
      userId: user.id,
      tokenHash: this.hashToken(refreshToken),
      expiresAt: new Date(Date.now() + REFRESH_LIFETIME_MS),
      revokedAt: null,
    });
    await sessions.save(session);

    return {
      accessToken,
      refreshToken,
      csrfToken: randomBytes(32).toString('base64url'),
    };
  }

  private toPublicUser(user: User): PublicUser {
    return {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      role: user.role,
      accountStatus: user.accountStatus,
      emailVerified: user.emailVerified,
      passwordChangedAt: user.passwordChangedAt,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  private normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  private hashPassword(password: string): Promise<string> {
    this.assertBcryptPasswordLength(password);
    return bcrypt.hash(password, BCRYPT_ROUNDS);
  }

  private comparePassword(password: string, hash: string): Promise<boolean> {
    if (Buffer.byteLength(password, 'utf8') > 72) {
      return Promise.resolve(false);
    }
    return bcrypt.compare(password, hash);
  }

  private assertBcryptPasswordLength(password: string): void {
    if (Buffer.byteLength(password, 'utf8') > 72) {
      throw new BadRequestException('Password cannot exceed 72 UTF-8 bytes');
    }
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private hashOtp(otp: string, email: string): string {
    const otpKey = createHmac(
      'sha256',
      this.configService.getOrThrow<string>('JWT_SECRET'),
    )
      .update('zevorah:password-reset-otp:v1')
      .digest();
    return createHmac('sha256', otpKey).update(`${email}:${otp}`).digest('hex');
  }

  private safeEqualHex(left: string, right: string): boolean {
    const leftBuffer = Buffer.from(left, 'hex');
    const rightBuffer = Buffer.from(right, 'hex');
    return (
      leftBuffer.length === rightBuffer.length &&
      timingSafeEqual(leftBuffer, rightBuffer)
    );
  }

  private get refreshSecret(): string {
    return createHmac(
      'sha256',
      this.configService.getOrThrow<string>('JWT_SECRET'),
    )
      .update('zevorah:refresh-token:v1')
      .digest('hex');
  }
}
