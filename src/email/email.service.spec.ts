import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ServiceUnavailableException } from '@nestjs/common';
import { renderBrandedEmail } from './email.templates.js';
import { EmailService } from './email.service.js';

const { mockSend } = vi.hoisted(() => ({ mockSend: vi.fn() }));

vi.mock('resend', () => ({
  Resend: class {
    emails = { send: mockSend };
  },
}));

describe('EmailService', () => {
  let service: EmailService;

  beforeEach(async () => {
    mockSend.mockReset().mockResolvedValue({
      data: { id: 'resend-message-id' },
      error: null,
    });

    const moduleRef = await Test.createTestingModule({
      providers: [
        EmailService,
        {
          provide: ConfigService,
          useValue: {
            get: vi.fn((key: string) => {
              const values: Record<string, string> = {
                RESEND_API_KEY: 'test-key',
                RESEND_FROM_EMAIL: 'ZEVORAH <noreply@example.com>',
              };
              return values[key];
            }),
          },
        },
      ],
    }).compile();

    service = moduleRef.get(EmailService);
  });

  it('sends through Resend using environment-based sender settings', async () => {
    await expect(
      service.sendEmail({
        to: 'person@example.com',
        subject: 'Test',
        html: '<p>Hello</p>',
      }),
    ).resolves.toBe('resend-message-id');

    expect(mockSend).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'ZEVORAH <noreply@example.com>',
        to: 'person@example.com',
        subject: 'Test',
      }),
    );
  });

  it('reports missing Resend configuration explicitly', async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        EmailService,
        {
          provide: ConfigService,
          useValue: { get: vi.fn().mockReturnValue(undefined) },
        },
      ],
    }).compile();
    const unconfiguredService = moduleRef.get(EmailService);

    await expect(
      unconfiguredService.sendEmail({
        to: 'person@example.com',
        subject: 'Test',
        html: '<p>Hello</p>',
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('surfaces Resend API errors as service-unavailable responses', async () => {
    mockSend.mockResolvedValue({
      data: null,
      error: { name: 'validation_error', message: 'Request rejected' },
    });

    await expect(
      service.sendEmail({
        to: 'person@example.com',
        subject: 'Test',
        html: '<p>Hello</p>',
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('escapes dynamic text in the reusable branded HTML template', () => {
    const html = renderBrandedEmail({
      title: '<script>alert(1)</script>',
      preheader: 'A preview & more',
      paragraphs: ['<img src=x onerror=alert(1)>'],
    });

    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('A preview &amp; more');
    expect(html).not.toContain('<img src=x');
  });
});
