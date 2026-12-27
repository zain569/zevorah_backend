import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { EmailService } from '../email/email.service.js';
import { EmailVerificationToken } from '../auth/entities/email-verification-token.entity.js';
import { User } from './entities/user.entity.js';
import { UsersService } from './users.service.js';

describe('UsersService', () => {
  let service: UsersService;

  beforeEach(async () => {
    const repository = {
      findOne: vi.fn(),
      create: vi.fn(),
      save: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
      countBy: vi.fn(),
      createQueryBuilder: vi.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getRepositoryToken(User), useValue: repository },
        {
          provide: getRepositoryToken(EmailVerificationToken),
          useValue: {
            create: vi.fn(),
            save: vi.fn(),
            update: vi.fn(),
          },
        },
        { provide: DataSource, useValue: { transaction: vi.fn() } },
        {
          provide: EmailService,
          useValue: { sendEmailVerification: vi.fn() },
        },
        { provide: ConfigService, useValue: { get: vi.fn() } },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
