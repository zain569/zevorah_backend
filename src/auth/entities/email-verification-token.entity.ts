import {
  Column,
  Check,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { User } from '../../users/entities/user.entity.js';

export type EmailVerificationPurpose = 'REGISTRATION' | 'EMAIL_CHANGE';

@Entity('email_verification_tokens')
@Check(
  'CHK_email_verification_tokens_purpose',
  `"purpose" IN ('REGISTRATION', 'EMAIL_CHANGE')`,
)
@Index('IDX_email_verification_tokens_user', ['userId'])
@Index('UQ_email_verification_tokens_hash', ['tokenHash'], { unique: true })
export class EmailVerificationToken {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, (user) => user.emailVerificationTokens, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'userId' })
  user: Relation<User>;

  @Column({ type: 'varchar', length: 64 })
  tokenHash: string;

  @Column({ type: 'varchar', length: 255 })
  pendingEmail: string;

  @Column({ type: 'varchar', length: 20 })
  purpose: EmailVerificationPurpose;

  @Column({ type: 'timestamptz' })
  expiresAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  usedAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
