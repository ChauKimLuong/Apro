import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { AuthSessionGuard } from '../auth/guards/auth-session.guard';
import { AuthorizationService } from './authorization.service';
import { CreateSystemRoleDto } from './dto/create-system-role.dto';
import { RoleAssignGuard } from './guards/role-assign.guard';

@Controller('system-roles')
@UseGuards(AuthSessionGuard, RoleAssignGuard)
export class SystemRolesController {
  constructor(private readonly authorization: AuthorizationService) {}

  @Get()
  listSystemRoles() {
    return this.authorization.listSystemRoles();
  }

  @Get('permissions')
  listAssignablePermissions() {
    return this.authorization.listAssignablePermissions();
  }

  @Post()
  createSystemRole(@Body() dto: CreateSystemRoleDto) {
    return this.authorization.createSystemRole(dto);
  }
}
