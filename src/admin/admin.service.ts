import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, IsNull, Repository } from 'typeorm';
import bcrypt from 'bcryptjs';
import { AdminEmailDto } from './dto/admin-email.dto.js';
import { SetupAdminDto } from './dto/setup-admin.dto.js';
import { AdminLoginDto } from './dto/admin-login.dto.js';
import { ChangeAdminPasswordDto } from './dto/change-admin-password.dto.js';
import { AdminPrincipal } from './admin-auth.types.js';
import { Admin } from './entities/admin.entity.js';
import { AdminSession } from './entities/admin-session.entity.js';
import { AdminSetupState } from './entities/admin-setup-state.entity.js';

const BCRYPT_ROUNDS = 12;

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(AdminSession)
    private readonly sessionRepository: Repository<AdminSession>,
    private readonly dataSource: DataSource,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async setupInitialAdmin(input: SetupAdminDto) {
    this.validatePassword(input.password);
    const email = this.normalizeEmail(input.email);
    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

    const admin = await this.dataSource.transaction(async (manager) => {
      const setupState = await manager
        .getRepository(AdminSetupState)
        .findOne({
          where: { id: 1 },
          lock: { mode: 'pessimistic_write' },
        });

      if (!setupState) {
        throw new ConflictException(
          'Admin setup is unavailable until its database migration is applied',
        );
      }

      const admins = manager.getRepository(Admin);
      if (setupState.completedAt || (await admins.count()) > 0) {
        throw new ConflictException(
          'Initial admin setup has already been completed',
        );
      }

      const createdAdmin = await admins.save(
        admins.create({
          id: randomUUID(),
          email,
          passwordHash,
        }),
      );
      setupState.completedAt = new Date();
      await manager.getRepository(AdminSetupState).save(setupState);
      return createdAdmin;
    });

    return this.toPublicAdmin(admin);
  }

  async login(input: AdminLoginDto) {
    this.validatePassword(input.password);
    const email = this.normalizeEmail(input.email);
    const expiresIn = this.getAccessTokenTtlSeconds();

    return this.dataSource.transaction(async (manager) => {
      const admins = manager.getRepository(Admin);
      const admin = await admins
        .createQueryBuilder('admin')
        .addSelect('admin.passwordHash')
        .setLock('pessimistic_read')
        .where('admin.email = :email', { email })
        .getOne();

      if (!admin || !(await bcrypt.compare(input.password, admin.passwordHash))) {
        throw new UnauthorizedException('Invalid email or password');
      }

      const sessionId = randomUUID();
      const expiresAt = new Date(Date.now() + expiresIn * 1000);
      await manager.getRepository(AdminSession).save({
        jti: sessionId,
        adminId: admin.id,
        expiresAt,
        revokedAt: null,
      });

      const accessToken = await this.jwtService.signAsync(
        { sub: admin.id, jti: sessionId },
        { expiresIn },
      );

      return {
        accessToken,
        tokenType: 'Bearer' as const,
        expiresIn,
        admin: this.toPublicAdmin(admin),
      };
    });
  }

  async logout(principal: AdminPrincipal): Promise<{ message: string }> {
    await this.sessionRepository.update(
      {
        jti: principal.sessionId,
        adminId: principal.adminId,
        revokedAt: IsNull(),
      },
      { revokedAt: new Date() },
    );

    return { message: 'Logged out successfully' };
  }

  async changePassword(
    principal: AdminPrincipal,
    input: ChangeAdminPasswordDto,
  ): Promise<{ message: string }> {
    this.validatePassword(input.currentPassword);
    this.validatePassword(input.newPassword);

    if (input.currentPassword === input.newPassword) {
      throw new BadRequestException(
        'The new password must be different from the current password',
      );
    }

    await this.dataSource.transaction(async (manager) => {
      const admins = manager.getRepository(Admin);
      const admin = await admins
        .createQueryBuilder('admin')
        .addSelect('admin.passwordHash')
        .setLock('pessimistic_write')
        .where('admin.id = :id', { id: principal.adminId })
        .getOne();

      if (!admin) {
        throw new UnauthorizedException('Admin account no longer exists');
      }
      if (
        !(await bcrypt.compare(input.currentPassword, admin.passwordHash))
      ) {
        throw new UnauthorizedException('Current password is incorrect');
      }

      admin.passwordHash = await bcrypt.hash(input.newPassword, BCRYPT_ROUNDS);
      await admins.save(admin);
      await manager.getRepository(AdminSession).update(
        { adminId: admin.id, revokedAt: IsNull() },
        { revokedAt: new Date() },
      );
    });

    return { message: 'Password changed. Sign in again with the new password.' };
  }

  private validatePassword(password: string): void {
    const byteLength = Buffer.byteLength(password, 'utf8');
    if (byteLength < 12 || byteLength > 72) {
      throw new BadRequestException(
        'Password must be between 12 and 72 UTF-8 bytes',
      );
    }
  }

  private normalizeEmail(email: AdminEmailDto['email']): string {
    return email.trim().toLowerCase();
  }

  private getAccessTokenTtlSeconds(): number {
    const expiresIn = Number(
      this.configService.get<string>('JWT_ACCESS_TOKEN_TTL_SECONDS') ?? 900,
    );
    if (
      !Number.isSafeInteger(expiresIn) ||
      expiresIn < 60 ||
      expiresIn > 86_400
    ) {
      throw new Error(
        'JWT_ACCESS_TOKEN_TTL_SECONDS must be between 60 and 86400',
      );
    }
    return expiresIn;
  }

  private toPublicAdmin(admin: Admin) {
    return {
      id: admin.id,
      email: admin.email,
      createdAt: admin.createdAt,
      updatedAt: admin.updatedAt,
    };
  }
}
