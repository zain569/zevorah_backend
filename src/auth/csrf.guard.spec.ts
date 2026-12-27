import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CsrfGuard } from './csrf.guard.js';

describe('CsrfGuard', () => {
  const reflector = {
    getAllAndOverride: vi.fn().mockReturnValue(false),
  } as unknown as Reflector;
  const contextFor = (request: object) =>
    ({
      switchToHttp: () => ({ getRequest: () => request }),
      getHandler: () => vi.fn(),
      getClass: () => vi.fn(),
    }) as ExecutionContext;

  it('requires matching cookie and header tokens for cookie-authenticated mutations', () => {
    const guard = new CsrfGuard(reflector);
    const request = {
      method: 'PATCH',
      headers: {
        cookie: 'access_token=access; csrf_token=csrf-value',
        'x-csrf-token': 'wrong-value',
      },
    };

    expect(() => guard.canActivate(contextFor(request))).toThrow(
      ForbiddenException,
    );
  });

  it('allows the matching CSRF token and safe methods', () => {
    const guard = new CsrfGuard(reflector);
    const mutation = {
      method: 'PATCH',
      headers: {
        cookie: 'access_token=access; csrf_token=csrf-value',
        'x-csrf-token': 'csrf-value',
      },
    };
    const read = {
      method: 'GET',
      headers: { cookie: 'access_token=access' },
    };

    expect(guard.canActivate(contextFor(mutation))).toBe(true);
    expect(guard.canActivate(contextFor(read))).toBe(true);
  });

  it('requires CSRF even before authentication on routes marked as requiring it', () => {
    reflector.getAllAndOverride = vi.fn().mockReturnValue(true);
    const guard = new CsrfGuard(reflector);
    const request = {
      method: 'POST',
      headers: { cookie: 'csrf_token=csrf-value' },
    };

    expect(() => guard.canActivate(contextFor(request))).toThrow(
      ForbiddenException,
    );
    reflector.getAllAndOverride = vi.fn().mockReturnValue(false);
  });
});
