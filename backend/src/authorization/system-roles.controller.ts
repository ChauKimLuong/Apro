import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthSessionGuard } from '../auth/guards/auth-session.guard';
import { AuthorizationService } from './authorization.service';
import { CreateSystemRoleDto } from './dto/create-system-role.dto';
import { UpdateSystemRoleStatusDto } from './dto/update-system-role-status.dto';
import { UpdateSystemRoleDto } from './dto/update-system-role.dto';
import { RoleAssignGuard } from './guards/role-assign.guard';

const systemRoleIdPipe = new ParseUUIDPipe({
  version: '4',
  exceptionFactory: () =>
    new BadRequestException({
      statusCode: 400,
      code: 'INVALID_SYSTEM_ROLE_ID',
      message: 'Vui lòng chọn lại vai trò từ danh mục.',
    }),
});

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

  @Get('permissions/catalog')
  listPermissionCatalog() {
    return this.authorization.listPermissionCatalog();
  }

  @Post()
  createSystemRole(@Body() dto: CreateSystemRoleDto) {
    return this.authorization.createSystemRole(dto);
  }

  @Patch(':systemRoleId')
  updateSystemRole(
    @Param('systemRoleId', systemRoleIdPipe) systemRoleId: string,
    @Body() dto: UpdateSystemRoleDto,
  ) {
    return this.authorization.updateSystemRole(systemRoleId, dto);
  }

  @Patch(':systemRoleId/status')
  updateSystemRoleStatus(
    @Param('systemRoleId', systemRoleIdPipe) systemRoleId: string,
    @Body() dto: UpdateSystemRoleStatusDto,
  ) {
    return this.authorization.updateSystemRoleStatus(
      systemRoleId,
      dto.isActive,
    );
  }
}
