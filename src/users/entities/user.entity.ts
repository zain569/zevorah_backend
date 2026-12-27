import {
  Column,
  Check,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { EmailVerificationToken } from '../../auth/entities/email-verification-token.entity.js';
import { PasswordResetOtp } from '../../auth/entities/password-reset-otp.entity.js';
import { RefreshSession } from '../../auth/entities/refresh-session.entity.js';

export const UserRole = {
  CUSTOMER: 'CUSTOMER',
  ADMIN: 'ADMIN',
} as const;
export type UserRole = (typeof UserRole)[keyof typeof UserRole];

export const AccountStatus = {
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
  DEACTIVATED: 'DEACTIVATED',
} as const;
export type AccountStatus = (typeof AccountStatus)[keyof typeof AccountStatus];

@Entity('users')
@Check(
  'CHK_users_account_status',
  `"accountStatus" IN ('ACTIVE', 'SUSPENDED', 'DEACTIVATED')`,
)
@Check('CHK_users_role', `"role" IN ('CUSTOMER', 'ADMIN')`)
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 100 })
  firstName: string;

  @Column({ type: 'varchar', length: 100 })
  lastName: string;

  @Column({ type: 'varchar', length: 255, unique: true })
  email: string;

  @Column({ type: 'varchar', length: 255, select: false })
  password: string;

  @Column({ type: 'varchar', length: 20, default: UserRole.CUSTOMER })
  role: UserRole;

  @Column({ type: 'varchar', length: 20, default: AccountStatus.ACTIVE })
  accountStatus: AccountStatus;

  @Column({ type: 'boolean', default: false })
  emailVerified: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  passwordChangedAt: Date | null;

  @Column({ type: 'integer', default: 0 })
  tokenVersion: number;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt: Date;

  @DeleteDateColumn({ type: 'timestamptz', nullable: true })
  deletedAt: Date | null;

  @OneToMany(() => RefreshSession, (session) => session.user)
  refreshSessions: RefreshSession[];

  @OneToMany(() => PasswordResetOtp, (otp) => otp.user)
  passwordResetOtps: PasswordResetOtp[];

  @OneToMany(() => EmailVerificationToken, (verification) => verification.user)
  emailVerificationTokens: EmailVerificationToken[];
}
