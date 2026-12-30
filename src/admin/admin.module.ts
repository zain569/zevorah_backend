import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminAuthGuard } from './admin-auth.guard.js';
import { AdminController } from './admin.controller.js';
import { AdminService } from './admin.service.js';
import { AdminSetupKeyGuard } from './admin-setup-key.guard.js';
import { Admin } from './entities/admin.entity.js';
import { AdminSession } from './entities/admin-session.entity.js';
import { AdminSetupState } from './entities/admin-setup-state.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([Admin, AdminSession, AdminSetupState])],
  controllers: [AdminController],
  providers: [AdminService, AdminAuthGuard, AdminSetupKeyGuard],
})
export class AdminModule {}
