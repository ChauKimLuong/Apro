import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isTransactionWriteConflict } from '../database/transaction-write-conflict';
import { Prisma, type PermissionCode } from '../generated/prisma/client';
import {
  AuthorizationRepository,
  type SystemRoleWithPermissions,
} from './authorization.repository';
import type { CreateRoleAssignmentDto } from './dto/create-role-assignment.dto';
import type { CreateSystemRoleDto } from './dto/create-system-role.dto';
import type { UpdateSystemRoleDto } from './dto/update-system-role.dto';

function toRoleResponse({
  rolePermissions,
  ...role
}: SystemRoleWithPermissions) {
  return {
    ...role,
    permissions: rolePermissions.map(({ permission }) => permission),
  };
}

@Injectable()
export class AuthorizationService {
  constructor(private readonly authorization: AuthorizationRepository) {}

  async assertPermissionForUnit(
    userId: string,
    actorAssignmentId: string,
    code: PermissionCode,
    targetUnitId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const allowed = await this.authorization.hasPermissionForUnit(
      userId,
      actorAssignmentId,
      code,
      targetUnitId,
      tx,
    );

    if (!allowed) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'MISSING_PERMISSION',
        message: 'Bạn không có quyền thực hiện thao tác trong đơn vị này.',
      });
    }
  }

  async listOwnAssignmentAccess(userId: string) {
    const assignments = await this.authorization.findOwnAssignmentAccess(
      userId,
      new Date(),
    );
    return {
      data: assignments.map(
        ({ id, organizationalUnit, roleAssignments, approvalTasks }) => ({
          ...(approvalTasks?.length && { hasDelegatedTasks: true }),
          assignmentId: id,
          unit: organizationalUnit,
          roles: roleAssignments.map(
            ({
              id: grantId,
              scopeType,
              validFrom,
              validUntil,
              systemRole,
            }) => ({
              grantId,
              scopeType,
              validFrom,
              validUntil,
              ...toRoleResponse(systemRole),
            }),
          ),
        }),
      ),
    };
  }

  async listSystemRoles() {
    const roles = await this.authorization.listSystemRoles();

    return { data: roles.map(toRoleResponse) };
  }

  async listAssignablePermissions() {
    return { data: await this.authorization.listAssignablePermissions() };
  }

  async listPermissionCatalog() {
    const permissions = await this.authorization.listPermissionCatalog();
    return {
      data: permissions.map((permission) => ({
        ...permission,
        assignable: permission.code !== 'ROLE_ASSIGN',
      })),
    };
  }

  private async assertAssignablePermissions(permissionCodes: PermissionCode[]) {
    const permissions =
      await this.authorization.listAssignablePermissions(permissionCodes);

    if (permissions.length !== permissionCodes.length) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'ROLE_PERMISSION_NOT_ASSIGNABLE',
        message:
          'Có quyền không tồn tại hoặc không được phép cấp cho vai trò tùy chỉnh.',
      });
    }
  }

  async createSystemRole(dto: CreateSystemRoleDto) {
    await this.assertAssignablePermissions(dto.permissionCodes);
    try {
      const role = await this.authorization.createSystemRole({
        code: `CUSTOM_${dto.code}`,
        name: dto.name,
        description: dto.description?.trim() || null,
        permissionCodes: dto.permissionCodes,
      });

      return {
        code: 'SYSTEM_ROLE_CREATED',
        message: 'Đã tạo vai trò.',
        data: toRoleResponse(role),
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException({
          statusCode: 409,
          code: 'SYSTEM_ROLE_CODE_EXISTS',
          message: 'Mã vai trò đã được sử dụng.',
        });
      }
      throw error;
    }
  }

  async updateSystemRole(id: string, dto: UpdateSystemRoleDto) {
    const { name, description, permissionCodes } = dto;
    if (
      name === undefined &&
      description === undefined &&
      permissionCodes === undefined
    ) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'SYSTEM_ROLE_UPDATE_EMPTY',
        message: 'Vui lòng nhập thông tin cần cập nhật.',
      });
    }
    if (permissionCodes !== undefined) {
      await this.assertAssignablePermissions(permissionCodes);
    }

    const role = await this.writeCustomSystemRole(id, {
      name,
      permissionCodes,
      description:
        description === undefined ? undefined : description?.trim() || null,
    });

    return {
      code: 'SYSTEM_ROLE_UPDATED',
      message: 'Đã cập nhật vai trò.',
      data: toRoleResponse(role),
    };
  }

  async updateSystemRoleStatus(id: string, isActive: boolean) {
    const role = await this.writeCustomSystemRole(id, { isActive });

    return {
      code: 'SYSTEM_ROLE_STATUS_UPDATED',
      message: isActive
        ? 'Đã kích hoạt lại vai trò.'
        : 'Đã ngừng sử dụng vai trò.',
      data: toRoleResponse(role),
    };
  }

  private async writeCustomSystemRole(
    id: string,
    changes: Parameters<AuthorizationRepository['updateSystemRole']>[1],
  ) {
    try {
      const result = await this.authorization.updateSystemRole(id, changes);

      if (result.kind === 'not-found') {
        throw new NotFoundException({
          statusCode: 404,
          code: 'SYSTEM_ROLE_NOT_FOUND',
          message: 'Không tìm thấy vai trò.',
        });
      }
      if (result.kind === 'protected') {
        throw new ConflictException({
          statusCode: 409,
          code: 'SYSTEM_ROLE_PROTECTED',
          message: 'Vai trò hệ thống được bảo vệ.',
        });
      }

      return result.role;
    } catch (error) {
      if (isTransactionWriteConflict(error)) {
        throw new ConflictException({
          statusCode: 409,
          code: 'SYSTEM_ROLE_CHANGED',
          message: 'Vai trò vừa được cập nhật. Vui lòng tải lại và thử lại.',
        });
      }
      throw error;
    }
  }

  async listRoleAssignments(employeeAssignmentId: string) {
    const assignment =
      await this.authorization.findRoleAssignments(employeeAssignmentId);

    if (!assignment) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'ASSIGNMENT_NOT_FOUND',
        message: 'Không tìm thấy phân công trong hồ sơ nhân viên.',
      });
    }

    return { data: assignment.roleAssignments };
  }

  async createRoleAssignment(
    employeeAssignmentId: string,
    dto: CreateRoleAssignmentDto,
  ) {
    const now = new Date();
    const validFrom = dto.validFrom ? new Date(dto.validFrom) : now;
    const validUntil = dto.validUntil ? new Date(dto.validUntil) : null;

    if (
      !Number.isFinite(validFrom.getTime()) ||
      (validUntil &&
        (!Number.isFinite(validUntil.getTime()) || validUntil <= validFrom))
    ) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_ROLE_ASSIGNMENT_RANGE',
        message: 'Thời điểm hết hạn phải sau thời điểm bắt đầu.',
      });
    }

    const result = await this.authorization.createRoleAssignment({
      employeeAssignmentId,
      systemRoleId: dto.systemRoleId,
      scopeType: dto.scopeType,
      validFrom,
      validUntil,
      now,
    });

    switch (result.kind) {
      case 'created':
        return {
          code: 'ROLE_ASSIGNMENT_CREATED',
          message: 'Đã cấp vai trò cho phân công.',
          data: result.grant,
        };
      case 'assignment-not-found':
        throw new NotFoundException({
          statusCode: 404,
          code: 'ASSIGNMENT_NOT_FOUND',
          message: 'Không tìm thấy phân công trong hồ sơ nhân viên.',
        });
      case 'invalid-assignment':
        throw new BadRequestException({
          statusCode: 400,
          code: 'INVALID_ROLE_ASSIGNMENT_TARGET',
          message:
            'Vui lòng chọn thời gian cấp nằm trong thời hạn phân công đang hoạt động.',
        });
      case 'invalid-role':
        throw new BadRequestException({
          statusCode: 400,
          code: 'INVALID_SYSTEM_ROLE',
          message: 'Vui lòng chọn vai trò đang hoạt động.',
        });
      case 'overlap':
        throw new ConflictException({
          statusCode: 409,
          code: 'ROLE_ASSIGNMENT_OVERLAP',
          message:
            'Phân công đã có vai trò này trong khoảng thời gian được chọn.',
        });
      case 'changed':
        throw new ConflictException({
          statusCode: 409,
          code: 'ROLE_ASSIGNMENT_CHANGED',
          message: 'Dữ liệu vừa thay đổi. Vui lòng tải lại và thử lại.',
        });
    }
  }

  async revokeRoleAssignment(
    employeeAssignmentId: string,
    roleAssignmentId: string,
  ) {
    const grant = await this.authorization.revokeRoleAssignment(
      employeeAssignmentId,
      roleAssignmentId,
    );

    if (!grant) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'ROLE_ASSIGNMENT_NOT_FOUND',
        message: 'Không tìm thấy lần cấp vai trò trong phân công này.',
      });
    }

    return {
      code: 'ROLE_ASSIGNMENT_REVOKED',
      message: 'Vai trò đã được thu hồi.',
      data: grant,
    };
  }
}
