import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { AdminSetupKeyGuard } from './admin-setup-key.guard.js';

describe('AdminSetupKeyGuard', () => {
  async function createGuard(expectedKey: string) {
    const moduleRef = await Test.createTestingModule({
      providers: [
        AdminSetupKeyGuard,
        {
          provide: ConfigService,
          useValue: { get: vi.fn().mockReturnValue(expectedKey) },
        },
      ],
    }).compile();
    return moduleRef.get(AdminSetupKeyGuard);
  }

  function executionContext(setupKey?: string): ExecutionContext {
    const request = { headers: { 'x-admin-setup-key': setupKey } };
    return {
      switchToHttp: () => ({ getRequest: () => request }),
    } as ExecutionContext;
  }

  it('accepts the configured setup key', async () => {
    const guard = await createGuard('developer-only-test-key');
    expect(guard.canActivate(executionContext('developer-only-test-key'))).toBe(
      true,
    );
  });

  it('rejects a missing or incorrect setup key', async () => {
    const guard = await createGuard('developer-only-test-key');
    expect(() => guard.canActivate(executionContext())).toThrow(
      UnauthorizedException,
    );
    expect(() =>
      guard.canActivate(executionContext('incorrect-setup-key')),
    ).toThrow(UnauthorizedException);
  });
});
