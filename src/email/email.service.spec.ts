import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { EmailService } from './email.service.js';

const { mockSend } = vi.hoisted(() => ({
  mockSend: vi.fn(),
}));

vi.mock('resend', () => ({
  Resend: class {
    emails = { send: mockSend };
  },
}));

describe('EmailService', () => {
  let service: EmailService;
  let configGet: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    configGet = vi.fn((key: string) => {
      const values: Record<string, string> = {
        RESEND_API_KEY: 'test-api-key',
        RESEND_FROM_EMAIL: 'ZEVORAH <noreply@example.com>',
      };
      return values[key];
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmailService,
        { provide: ConfigService, useValue: { get: configGet } },
      ],
    }).compile();

    service = module.get<EmailService>(EmailService);
    service.onModuleInit();
    mockSend.mockReset().mockResolvedValue({
      data: { id: 'email-id' },
      error: null,
    });
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('sends email using the configured Resend sender', async () => {
    await expect(
      service.sendEmail('customer@example.com', 'Welcome', '<p>Hello</p>'),
    ).resolves.toBe(true);

    expect(mockSend).toHaveBeenCalledWith({
      from: 'ZEVORAH <noreply@example.com>',
      to: 'customer@example.com',
      subject: 'Welcome',
      html: '<p>Hello</p>',
    });
  });

  it('returns false when Resend rejects the email', async () => {
    mockSend.mockResolvedValue({
      data: null,
      error: { message: 'Invalid sender', name: 'validation_error' },
    });

    await expect(
      service.sendEmail('customer@example.com', 'Welcome', '<p>Hello</p>'),
    ).resolves.toBe(false);
  });

  it('does not send when required Resend settings are missing', async () => {
    configGet.mockImplementation((key: string) =>
      key === 'RESEND_FROM_EMAIL' ? undefined : 'test-api-key',
    );
    service.onModuleInit();

    await expect(
      service.sendEmail('customer@example.com', 'Welcome', '<p>Hello</p>'),
    ).resolves.toBe(false);
    expect(mockSend).not.toHaveBeenCalled();
  });
});
