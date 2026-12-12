import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { isTransactionWriteConflict } from '../database/transaction-write-conflict';
import {
  Prisma,
  type PermissionCode,
  type RoleScopeType,
} from '../generated/prisma/client';

const systemRoleFields = {
  id: true,
  code: true,
  name: true,
  description: true,
  isActive: true,
} satisfies Prisma.SystemRoleSelect;

const systemRoleWithPermissionsFields = {
  ...systemRoleFields,
  rolePermissions: {
    orderBy: { permission: { code: 'asc' } },
    select: {
      permission: {
        select: { code: true, name: true },
      },
    },
  },
} satisfies Prisma.SystemRoleSelect;

export type SystemRoleWithPermissions = Prisma.SystemRoleGetPayload<{
  select: typeof systemRoleWithPermissionsFields;
}>;

const roleAssignmentFields = {
  id: true,
  scopeType: true,
  validFrom: true,
  validUntil: true,
  revokedAt: true,
  systemRole: { select: systemRoleFields },
} satisfies Prisma.RoleAssignmentSelect;

function activeAssignmentWhere(
  userId: string,
  now: Date,
): Prisma.EmployeeAssignmentWhereInput {
  return {
    userId,
    startedAt: { lte: now },
    OR: [{ endedAt: null }, { endedAt: { gt: now } }],
    user: { status: 'ACTIVE' },
    organizationalUnit: { status: 'ACTIVE' },
    position: { status: 'ACTIVE' },
  };
}

function effectiveRoleAssignmentWhere(
  now: Date,
  code?: PermissionCode,
): Prisma.RoleAssignmentWhereInput {
  return {
    revokedAt: null,
    validFrom: { lte: now },
    OR: [{ validUntil: null }, { validUntil: { gt: now } }],
    systemRole: {
      isActive: true,
      ...(code && { rolePermissions: { some: { permission: { code } } } }),
    },
  };
}

function activeGrantWhere(
  userId: string,
  actorAssignmentId: string,
  code: PermissionCode,
  now: Date,
): Prisma.RoleAssignmentWhereInput {
  return {
    ...effectiveRoleAssignmentWhere(now, code),
    employeeAssignmentId: actorAssignmentId,
    employeeAssignment: activeAssignmentWhere(userId, now),
  };
}

async function findUnitPath(
  tx: Prisma.TransactionClient,
  targetUnitId: string,
): Promise<Set<string> | null> {
  const path = new Set<string>();
  let unitId: string | null = targetUnitId;

  while (unitId) {
    const unit: { id: string; parentId: string | null } | null =
      await tx.organizationalUnit.findUnique({
        where: { id: unitId },
        select: { id: true, parentId: true },
      });

    if (!unit || path.has(unit.id)) return null;

    path.add(unit.id);
    unitId = unit.parentId;
  }

  return path;
}

@Injectable()
export class AuthorizationRepository {
  constructor(private readonly database: DatabaseService) {}

  findOwnAssignmentAccess(userId: string, now: Date) {
    return this.database.employeeAssignment.findMany({
      where: activeAssignmentWhere(userId, now),
      orderBy: [{ isPrimary: 'desc' }, { id: 'asc' }],
      select: {
        id: true,
        organizationalUnit: { select: { id: true, name: true } },
        approvalTasks: {
          where: { delegationId: { not: null }, status: { not: 'CANCELLED' } },
          take: 1,
          select: { id: true },
        },
        roleAssignments: {
          where: effectiveRoleAssignmentWhere(now),
          orderBy: [{ systemRole: { name: 'asc' } }, { id: 'asc' }],
          select: {
            id: true,
            scopeType: true,
            validFrom: true,
            validUntil: true,
            systemRole: { select: systemRoleWithPermissionsFields },
          },
        },
      },
    });
  }

  listSystemRoles() {
    return this.database.systemRole.findMany({
      select: systemRoleWithPermissionsFields,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
  }

  listPermissionCatalog() {
    return this.database.permission.findMany({
      select: { code: true, name: true },
      orderBy: { code: 'asc' },
    });
  }

  listAssignablePermissions(codes?: PermissionCode[]) {
    return this.database.permission.findMany({
      where: {
        code: { not: 'ROLE_ASSIGN', ...(codes && { in: codes }) },
      },
      select: { code: true, name: true },
      orderBy: { code: 'asc' },
    });
  }

  createSystemRole(input: {
    code: string;
    name: string;
    description: string | null;
    permissionCodes: PermissionCode[];
  }) {
    const { permissionCodes, ...role } = input;

    return this.database.systemRole.create({
      data: {
        ...role,
        rolePermissions: {
          create: permissionCodes.map((code) => ({
            permission: { connect: { code } },
          })),
        },
      },
      select: systemRoleWithPermissionsFields,
    });
  }

  updateSystemRole(
    id: string,
    input: {
      name?: string;
      description?: string | null;
      permissionCodes?: PermissionCode[];
      isActive?: boolean;
    },
  ) {
    return this.database.$transaction(
      async (tx) => {
        const current = await tx.systemRole.findUnique({
          where: { id },
          select: { code: true },
        });

        if (!current) return { kind: 'not-found' } as const;
        if (!current.code.startsWith('CUSTOM_')) {
          return { kind: 'protected' } as const;
        }

        const { permissionCodes, ...fields } = input;
        if (permissionCodes !== undefined) {
          await tx.rolePermission.deleteMany({ where: { systemRoleId: id } });
        }

        const role = await tx.systemRole.update({
          where: { id },
          data: {
            ...fields,
            ...(permissionCodes !== undefined && {
              rolePermissions: {
                create: permissionCodes.map((code) => ({
                  permission: { connect: { code } },
                })),
              },
            }),
          },
          select: systemRoleWithPermissionsFields,
        });

        return { kind: 'updated', role } as const;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  findRoleAssignments(employeeAssignmentId: string) {
    return this.database.employeeAssignment.findUnique({
      where: { id: employeeAssignmentId },
      select: {
        roleAssignments: {
          orderBy: [{ validFrom: 'desc' }, { id: 'asc' }],
          select: roleAssignmentFields,
        },
      },
    });
  }

  async createRoleAssignment(input: {
    employeeAssignmentId: string;
    systemRoleId: string;
    scopeType: RoleScopeType;
    validFrom: Date;
    validUntil: Date | null;
    now: Date;
  }) {
    const { employeeAssignmentId, systemRoleId, scopeType, validFrom, now } =
      input;

    try {
      return await this.database.$transaction(
        async (tx) => {
          const assignment = await tx.employeeAssignment.findUnique({
            where: { id: employeeAssignmentId },
            select: {
              startedAt: true,
              endedAt: true,
              user: { select: { status: true } },
              organizationalUnit: { select: { status: true } },
              position: { select: { status: true } },
            },
          });
          if (!assignment) return { kind: 'assignment-not-found' } as const;

          const { startedAt, endedAt } = assignment;
          const validUntil = input.validUntil ?? endedAt;
          if (
            assignment.user.status !== 'ACTIVE' ||
            assignment.organizationalUnit.status !== 'ACTIVE' ||
            assignment.position.status !== 'ACTIVE' ||
            validFrom < startedAt ||
            (endedAt && (endedAt <= now || validFrom >= endedAt)) ||
            (endedAt && validUntil && validUntil > endedAt)
          ) {
            return { kind: 'invalid-assignment' } as const;
          }

          const role = await tx.systemRole.findUnique({
            where: { id: systemRoleId },
            select: { isActive: true },
          });
          if (!role?.isActive) return { kind: 'invalid-role' } as const;

          const overlap = await tx.roleAssignment.findFirst({
            where: {
              employeeAssignmentId,
              systemRoleId,
              scopeType,
              revokedAt: null,
              ...(validUntil && { validFrom: { lt: validUntil } }),
              OR: [{ validUntil: null }, { validUntil: { gt: validFrom } }],
            },
            select: { id: true },
          });
          if (overlap) return { kind: 'overlap' } as const;

          const grant = await tx.roleAssignment.create({
            data: {
              employeeAssignmentId,
              systemRoleId,
              scopeType,
              validFrom,
              validUntil,
            },
            select: roleAssignmentFields,
          });
          return { kind: 'created', grant } as const;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (isTransactionWriteConflict(error))
        return { kind: 'changed' } as const;
      throw error;
    }
  }

  async revokeRoleAssignment(
    employeeAssignmentId: string,
    roleAssignmentId: string,
  ) {
    const where = { id: roleAssignmentId, employeeAssignmentId };

    return this.database.$transaction(
      async (tx) => {
        await tx.roleAssignment.updateMany({
          where: { ...where, revokedAt: null },
          data: { revokedAt: new Date() },
        });

        return tx.roleAssignment.findUnique({
          where,
          select: roleAssignmentFields,
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  async hasPermissionOnOwnAssignment(
    userId: string,
    actorAssignmentId: string,
    code: PermissionCode,
  ): Promise<boolean> {
    const now = new Date();
    if (code === 'FORM_CREATE' || code === 'FORM_UPDATE') {
      const assignment = await this.database.employeeAssignment.findFirst({
        where: { id: actorAssignmentId, ...activeAssignmentWhere(userId, now) },
        select: { id: true },
      });
      return assignment !== null;
    }

    const grant = await this.database.roleAssignment.findFirst({
      where: activeGrantWhere(userId, actorAssignmentId, code, now),
      select: { id: true },
    });

    return grant !== null;
  }

  async isActiveAssignmentForUser(
    userId: string,
    actorAssignmentId: string,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    const assignment = await tx.employeeAssignment.findFirst({
      where: {
        ...activeAssignmentWhere(userId, new Date()),
        id: actorAssignmentId,
      },
      select: { id: true },
    });
    return assignment !== null;
  }

  async listAssignmentUnitAncestors(
    actorAssignmentId: string,
    tx: Prisma.TransactionClient,
    userId?: string,
  ) {
    const assignment = await tx.employeeAssignment.findUnique({
      where: {
        ...(userId === undefined
          ? {}
          : activeAssignmentWhere(userId, new Date())),
        id: actorAssignmentId,
      },
      select: { organizationalUnitId: true },
    });
    if (!assignment) return [];

    const path = await findUnitPath(tx, assignment.organizationalUnitId);
    if (!path) return [];

    const units = await tx.organizationalUnit.findMany({
      where: { id: { in: [...path] }, status: 'ACTIVE' },
      select: { id: true, name: true, type: true },
    });
    const byId = new Map(units.map((unit) => [unit.id, unit]));
    return [...path].flatMap((id) => {
      const unit = byId.get(id);
      return unit ? [unit] : [];
    });
  }

  findAssignmentPermissionScopes(
    userId: string,
    actorAssignmentId: string,
    code: PermissionCode,
    tx: Prisma.TransactionClient,
  ) {
    return tx.roleAssignment.findMany({
      where: activeGrantWhere(userId, actorAssignmentId, code, new Date()),
      select: {
        scopeType: true,
        employeeAssignment: { select: { organizationalUnitId: true } },
      },
    });
  }

  async hasGlobalPermission(
    userId: string,
    actorAssignmentId: string,
    code: PermissionCode,
  ): Promise<boolean> {
    const grant = await this.database.roleAssignment.findFirst({
      where: {
        ...activeGrantWhere(userId, actorAssignmentId, code, new Date()),
        scopeType: 'GLOBAL',
      },
      select: { id: true },
    });

    return grant !== null;
  }

  async hasPermissionForUnit(
    userId: string,
    actorAssignmentId: string,
    code: PermissionCode,
    targetUnitId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    const check = async (client: Prisma.TransactionClient) => {
      const grants = await this.findAssignmentPermissionScopes(
        userId,
        actorAssignmentId,
        code,
        client,
      );

      if (grants.some((grant) => grant.scopeType === 'GLOBAL')) return true;
      if (grants.length === 0) return false;

      const path = await findUnitPath(client, targetUnitId);
      if (!path) return false;

      return grants.some(
        (grant) =>
          grant.scopeType === 'ORGANIZATIONAL_UNIT' &&
          path.has(grant.employeeAssignment.organizationalUnitId),
      );
    };

    if (tx) return check(tx);

    return this.database.$transaction(check, {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
  }
}
