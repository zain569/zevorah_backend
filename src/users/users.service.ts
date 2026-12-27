import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  IsNull,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { createHash, randomBytes } from 'node:crypto';
import { EmailService } from '../email/email.service.js';
import { EmailVerificationToken } from '../auth/entities/email-verification-token.entity.js';
import { RefreshSession } from '../auth/entities/refresh-session.entity.js';
import { AccountStatus, User, UserRole } from './entities/user.entity.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { AdminUsersQueryDto } from './dto/admin-users-query.dto.js';
import { UpdateAccountStatusDto } from './dto/update-account-status.dto.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';

export type PublicUser = Pick<
  User,
  | 'id'
  | 'firstName'
  | 'lastName'
  | 'email'
  | 'role'
  | 'accountStatus'
  | 'emailVerified'
  | 'passwordChangedAt'
  | 'createdAt'
  | 'updatedAt'
>;

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly dataSource: DataSource,
    private readonly emailService: EmailService,
    private readonly configService: ConfigService,
    @InjectRepository(EmailVerificationToken)
    private readonly emailVerificationRepository: Repository<EmailVerificationToken>,
  ) {}

  async create(
    input: Pick<CreateUserDto, 'firstName' | 'lastName' | 'email' | 'password'>,
  ) {
    try {
      const user = this.userRepository.create({
        firstName: input.firstName.trim(),
        lastName: input.lastName.trim(),
        email: input.email.trim().toLowerCase(),
        password: input.password,
        role: UserRole.CUSTOMER,
        accountStatus: AccountStatus.ACTIVE,
        emailVerified: false,
        tokenVersion: 0,
      });
      return await this.userRepository.save(user);
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        'code' in error.driverError &&
        error.driverError.code === '23505'
      ) {
        throw new ConflictException('Email already registered');
      }
      throw error;
    }
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.userRepository
      .createQueryBuilder('user')
      .addSelect('user.password')
      .where('LOWER(user.email) = :email', {
        email: email.trim().toLowerCase(),
      })
      .getOne();
  }

  async emailExists(email: string, exceptUserId?: string): Promise<boolean> {
    const query = this.userRepository
      .createQueryBuilder('user')
      .withDeleted()
      .where('LOWER(user.email) = :email', {
        email: email.trim().toLowerCase(),
      });
    if (exceptUserId) {
      query.andWhere('user.id <> :exceptUserId', { exceptUserId });
    }
    return (await query.getCount()) > 0;
  }

  async requestEmailChange(
    userId: string,
    emailInput: string,
  ): Promise<boolean> {
    const email = emailInput.trim().toLowerCase();
    const user = await this.findOne(userId);
    if (email === user.email.toLowerCase()) {
      throw new BadRequestException('New email must be different');
    }
    if (await this.emailExists(email, userId)) {
      throw new ConflictException('Email already registered');
    }

    await this.emailVerificationRepository.update(
      { userId, purpose: 'EMAIL_CHANGE', usedAt: IsNull() },
      { usedAt: new Date() },
    );
    const rawToken = randomBytes(32).toString('base64url');
    const record = this.emailVerificationRepository.create({
      userId,
      pendingEmail: email,
      purpose: 'EMAIL_CHANGE',
      tokenHash: createHash('sha256').update(rawToken).digest('hex'),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      usedAt: null,
    });
    await this.emailVerificationRepository.save(record);

    const frontendUrl =
      this.configService.get<string>('FRONTEND_URL') ?? 'http://localhost:5173';
    const verificationUrl = new URL('/verify-email', frontendUrl);
    verificationUrl.searchParams.set('token', rawToken);
    return this.emailService.sendEmailVerification(
      email,
      user.firstName,
      verificationUrl.toString(),
    );
  }

  async findAuthUser(id: string): Promise<User | null> {
    return this.userRepository.findOne({
      where: { id },
      select: {
        id: true,
        role: true,
        accountStatus: true,
        emailVerified: true,
        tokenVersion: true,
      },
    });
  }

  async getProfile(id: string): Promise<PublicUser> {
    return this.toPublicUser(await this.findOne(id));
  }

  async updateProfile(
    id: string,
    input: UpdateProfileDto,
  ): Promise<PublicUser> {
    const changes: Partial<Pick<User, 'firstName' | 'lastName'>> = {};
    if (input.firstName !== undefined) {
      const firstName = input.firstName.trim();
      if (!firstName) {
        throw new BadRequestException('First name cannot be blank');
      }
      changes.firstName = firstName;
    }
    if (input.lastName !== undefined) {
      const lastName = input.lastName.trim();
      if (!lastName) {
        throw new BadRequestException('Last name cannot be blank');
      }
      changes.lastName = lastName;
    }
    if (Object.keys(changes).length === 0) {
      throw new BadRequestException('At least one profile field is required');
    }

    await this.userRepository.update({ id }, changes);
    return this.getProfile(id);
  }

  async findAdminUsers(query: AdminUsersQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const builder = this.userRepository
      .createQueryBuilder('user')
      .select([
        'user.id',
        'user.firstName',
        'user.lastName',
        'user.email',
        'user.role',
        'user.accountStatus',
        'user.emailVerified',
        'user.passwordChangedAt',
        'user.createdAt',
        'user.updatedAt',
      ]);

    if (query.search) {
      builder.andWhere(
        '(user.firstName ILIKE :search OR user.lastName ILIKE :search OR user.email ILIKE :search)',
        { search: `%${query.search.trim()}%` },
      );
    }
    if (query.role) {
      builder.andWhere('user.role = :role', { role: query.role });
    }
    if (query.accountStatus) {
      builder.andWhere('user.accountStatus = :accountStatus', {
        accountStatus: query.accountStatus,
      });
    }

    const [users, total] = await builder
      .orderBy('user.createdAt', query.sortOrder ?? 'DESC')
      .addOrderBy('user.id', query.sortOrder ?? 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    const [totalUsers, activeCustomers, admins] = await Promise.all([
      this.userRepository.count(),
      this.userRepository.countBy({
        role: UserRole.CUSTOMER,
        accountStatus: AccountStatus.ACTIVE,
      }),
      this.userRepository.countBy({ role: UserRole.ADMIN }),
    ]);

    return {
      data: users.map((user) => this.toPublicUser(user)),
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
      stats: {
        totalUsers,
        activeCustomers,
        admins,
      },
    };
  }

  async findAdminUser(id: string): Promise<PublicUser> {
    return this.toPublicUser(await this.findOne(id));
  }

  async updateAccountStatus(
    id: string,
    input: UpdateAccountStatusDto,
  ): Promise<{ user: PublicUser; emailSent: boolean }> {
    const previous = await this.findOne(id);
    if (previous.accountStatus === input.accountStatus) {
      return { user: this.toPublicUser(previous), emailSent: true };
    }

    const updated = await this.dataSource.transaction(async (manager) => {
      if (
        previous.role === UserRole.ADMIN &&
        previous.accountStatus === AccountStatus.ACTIVE &&
        input.accountStatus !== AccountStatus.ACTIVE
      ) {
        await this.assertNotLastActiveAdmin(manager, id);
      }

      await manager.getRepository(User).update(
        { id, deletedAt: IsNull() },
        {
          accountStatus: input.accountStatus,
          tokenVersion: () => '"tokenVersion" + 1',
        },
      );

      if (input.accountStatus !== AccountStatus.ACTIVE) {
        await manager
          .getRepository(RefreshSession)
          .update(
            { userId: id, revokedAt: IsNull() },
            { revokedAt: new Date() },
          );
      }

      return manager.getRepository(User).findOneByOrFail({ id });
    });

    let emailSent = true;
    if (
      input.accountStatus === AccountStatus.SUSPENDED ||
      (input.accountStatus === AccountStatus.ACTIVE &&
        previous.accountStatus !== AccountStatus.ACTIVE)
    ) {
      emailSent = await this.emailService.sendAccountStatus(
        updated.email,
        updated.firstName,
        input.accountStatus === AccountStatus.SUSPENDED
          ? 'SUSPENDED'
          : 'ACTIVE',
      );
    }

    return { user: this.toPublicUser(updated), emailSent };
  }

  async softDeleteUser(id: string, actorId: string): Promise<void> {
    if (id === actorId) {
      throw new ConflictException('You cannot deactivate your own account');
    }

    await this.dataSource.transaction(async (manager) => {
      const user = await manager.getRepository(User).findOneBy({ id });
      if (!user) {
        throw new NotFoundException('User not found');
      }

      if (
        user.role === UserRole.ADMIN &&
        user.accountStatus === AccountStatus.ACTIVE
      ) {
        await this.assertNotLastActiveAdmin(manager, id);
      }

      await manager.getRepository(User).update(
        { id },
        {
          accountStatus: AccountStatus.DEACTIVATED,
          tokenVersion: () => '"tokenVersion" + 1',
          deletedAt: new Date(),
        },
      );
      await manager
        .getRepository(RefreshSession)
        .update({ userId: id, revokedAt: IsNull() }, { revokedAt: new Date() });
    });
  }

  private async findOne(id: string): Promise<User> {
    const user = await this.userRepository.findOne({
      where: { id },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        role: true,
        accountStatus: true,
        emailVerified: true,
        passwordChangedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  private async assertNotLastActiveAdmin(
    manager: EntityManager,
    userId: string,
  ): Promise<void> {
    const activeAdmins = await manager
      .getRepository(User)
      .createQueryBuilder('user')
      .setLock('pessimistic_write')
      .where('user.role = :role', { role: UserRole.ADMIN })
      .andWhere('user.accountStatus = :status', {
        status: AccountStatus.ACTIVE,
      })
      .orderBy('user.id', 'ASC')
      .getMany();
    if (
      activeAdmins.length <= 1 ||
      !activeAdmins.some((user) => user.id !== userId)
    ) {
      throw new ConflictException(
        'Cannot remove or deactivate the last active admin',
      );
    }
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
}
