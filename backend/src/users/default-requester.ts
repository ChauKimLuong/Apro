import type { Prisma } from '../generated/prisma/client';

// Never grant an administrator's customized or disabled role as a default.
export async function grantDefaultRequester(
  tx: Prisma.TransactionClient,
  at: Date,
  assignmentId?: string,
) {
  const role = await tx.systemRole.findUnique({
    where: { code: 'REQUESTER' },
    select: {
      id: true,
      isActive: true,
      rolePermissions: { select: { permission: { select: { code: true } } } },
    },
  });
  if (!role?.isActive) return 0;
  const expected = new Set([
    'REQUEST_CREATE',
    'REQUEST_VIEW',
    'REQUEST_SUBMIT',
    'REQUEST_CANCEL',
  ]);
  const permissions = role.rolePermissions.map((link) => link.permission.code);
  if (
    permissions.length !== expected.size ||
    permissions.some((code) => !expected.has(code))
  )
    return 0;

  const assignments = await tx.employeeAssignment.findMany({
    where: {
      id: assignmentId,
      isPrimary: true,
      type: 'OFFICIAL',
      ...(assignmentId
        ? {}
        : {
            startedAt: { lte: at },
            OR: [{ endedAt: null }, { endedAt: { gt: at } }],
          }),
      user: {
        status: 'ACTIVE',
        ...(!assignmentId && {
          assignments: {
            none: {
              isPrimary: true,
              roleAssignments: { some: { systemRoleId: role.id } },
            },
          },
        }),
      },
      position: { status: 'ACTIVE' },
      organizationalUnit: { status: 'ACTIVE' },
      // Any explicit grant (including expired or revoked) takes precedence.
      roleAssignments: { none: { systemRoleId: role.id } },
    },
    select: { id: true, startedAt: true, endedAt: true },
  });
  if (!assignments.length) return 0;
  const result = await tx.roleAssignment.createMany({
    data: assignments.map((a) => ({
      employeeAssignmentId: a.id,
      systemRoleId: role.id,
      scopeType: 'ORGANIZATIONAL_UNIT' as const,
      validFrom: a.startedAt > at ? a.startedAt : at,
      validUntil: a.endedAt,
    })),
  });
  return result.count;
}
