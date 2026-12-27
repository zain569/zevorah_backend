import { Test, TestingModule } from '@nestjs/testing';
import type { Response } from 'express';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { CsrfGuard } from './csrf.guard.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';

describe('AuthController', () => {
  let controller: AuthController;
  let authService: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(async () => {
    authService = {
      register: vi.fn(),
      login: vi.fn(),
      refresh: vi.fn(),
      logout: vi.fn(),
      me: vi.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: authService }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(CsrfGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<AuthController>(AuthController);
  });

  it('stores tokens in HttpOnly cookies and returns only the CSRF token', async () => {
    authService.login.mockResolvedValue({
      user: { id: 'user-id' },
      accessToken: 'access',
      refreshToken: 'refresh',
      csrfToken: 'csrf',
    });
    const cookie = vi.fn();
    const response = { cookie } as unknown as Response;

    const result = await controller.login(
      { email: 'ada@example.com', password: 'a long secure password' },
      response,
    );

    expect(result).toEqual({ user: { id: 'user-id' }, csrfToken: 'csrf' });
    expect(cookie).toHaveBeenCalledTimes(3);
    expect(cookie).toHaveBeenCalledWith(
      'access_token',
      'access',
      expect.objectContaining({ httpOnly: true, maxAge: 15 * 60 * 1000 }),
    );
    expect(cookie).toHaveBeenCalledWith(
      'refresh_token',
      'refresh',
      expect.objectContaining({
        httpOnly: true,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      }),
    );
    expect(cookie).toHaveBeenCalledWith(
      'csrf_token',
      'csrf',
      expect.objectContaining({ httpOnly: false }),
    );
  });
});
