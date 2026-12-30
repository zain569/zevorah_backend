import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AdminAuthGuard } from './admin-auth.guard.js';
import { AdminSetupKeyGuard } from './admin-setup-key.guard.js';
import { AdminService } from './admin.service.js';
import { CurrentAdmin } from './current-admin.decorator.js';
import type { AdminPrincipal } from './admin-auth.types.js';
import { AdminLoginDto } from './dto/admin-login.dto.js';
import { ChangeAdminPasswordDto } from './dto/change-admin-password.dto.js';
import { SetupAdminDto } from './dto/setup-admin.dto.js';

@Controller('api/admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Post('setup')
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @UseGuards(AdminSetupKeyGuard)
  setup(@Body() input: SetupAdminDto) {
    return this.adminService.setupInitialAdmin(input);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  login(@Body() input: AdminLoginDto) {
    return this.adminService.login(input);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AdminAuthGuard)
  logout(@CurrentAdmin() principal: AdminPrincipal) {
    return this.adminService.logout(principal);
  }

  @Patch('change-password')
  @UseGuards(AdminAuthGuard)
  changePassword(
    @CurrentAdmin() principal: AdminPrincipal,
    @Body() input: ChangeAdminPasswordDto,
  ) {
    return this.adminService.changePassword(principal, input);
  }
}
