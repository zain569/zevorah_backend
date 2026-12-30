import {
  createParamDecorator,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { AdminPrincipal } from './admin-auth.types.js';

interface AuthenticatedRequest {
  admin?: AdminPrincipal;
}

export const CurrentAdmin = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AdminPrincipal => {
    const request =
      context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.admin) {
      throw new UnauthorizedException();
    }

    return request.admin;
  },
);
