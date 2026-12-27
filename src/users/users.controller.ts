import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  Req,
  UseGuards,
  BadRequestException,
} from '@nestjs/common';
import { CsrfGuard } from '../auth/csrf.guard.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import type { AuthenticatedRequest } from '../auth/jwt-auth.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { UserRole } from './entities/user.entity.js';
import { AdminUsersQueryDto } from './dto/admin-users-query.dto.js';
import { ChangeEmailDto } from './dto/change-email.dto.js';
import { DeleteUserDto } from './dto/delete-user.dto.js';
import { UpdateAccountStatusDto } from './dto/update-account-status.dto.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { UsersService } from './users.service.js';

@Controller('users')
@UseGuards(JwtAuthGuard, CsrfGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('profile')
  getProfile(@Req() request: AuthenticatedRequest) {
    return this.usersService.getProfile(request.user.sub);
  }

  @Patch('profile')
  updateProfile(
    @Req() request: AuthenticatedRequest,
    @Body() input: UpdateProfileDto,
  ) {
    return this.usersService.updateProfile(request.user.sub, input);
  }

  @Patch('change-email')
  async changeEmail(
    @Req() request: AuthenticatedRequest,
    @Body() input: ChangeEmailDto,
  ) {
    const emailSent = await this.usersService.requestEmailChange(
      request.user.sub,
      input.email,
    );
    return {
      message: 'Check the new email address to verify the change.',
      emailSent,
    };
  }

  @Get()
  @Roles(UserRole.ADMIN)
  @UseGuards(RolesGuard)
  findAll(@Query() query: AdminUsersQueryDto) {
    return this.usersService.findAdminUsers(query);
  }

  @Get(':id')
  @Roles(UserRole.ADMIN)
  @UseGuards(RolesGuard)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.usersService.findAdminUser(id);
  }

  @Patch(':id/status')
  @Roles(UserRole.ADMIN)
  @UseGuards(RolesGuard)
  updateAccountStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateAccountStatusDto,
  ) {
    return this.usersService.updateAccountStatus(id, input);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @UseGuards(RolesGuard)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: DeleteUserDto,
    @Req() request: AuthenticatedRequest,
  ) {
    if (input?.confirm !== true) {
      throw new BadRequestException('Explicit delete confirmation is required');
    }
    await this.usersService.softDeleteUser(id, request.user.sub);
    return { success: true };
  }
}
