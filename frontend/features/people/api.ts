import { api } from '@/lib/api/client';

type Reference = { id: string; name: string };
type Employee = {
  id: string;
  userId?: string;
  employeeCode: string;
  fullName: string;
  email: string;
  status: string;
};
type Assignment = {
  roleAssignments?: Grant[];
  id: string;
  organizationalUnit: Reference;
  position: Reference;
  startedAt: string;
  endedAt: string | null;
  isPrimary: boolean;
  type: string;
  manager?: { fullName: string } | null;
  managerAssignmentId?: string | null;
  canAct: boolean;
};
type Grant = {
  id: string;
  scopeType: string;
  validFrom: string;
  validUntil: string | null;
  revokedAt: string | null;
  systemRole: { code: string; name: string };
};
export async function loadPeople(path: string, signal?: AbortSignal) {
  const includeRoles = path === 'people-with-roles';
  const { data } = await api<{ data: (Employee & { assignments: Assignment[] })[] }>(
    includeRoles ? 'employees/directory/roles' : 'employees/directory',
    'GET',
    undefined,
    { signal },
  );
  return data.map((detail) => {
    return {
      id: detail.id,
      user_id: detail.userId ?? detail.id,
      employee_code: detail.employeeCode,
      full_name: detail.fullName,
      email: detail.email,
      status: detail.status,
      assignments: detail.assignments.map((assignment) => {
        const roles = assignment.roleAssignments ?? [];
        return {
          id: assignment.id,
          unit_id: assignment.organizationalUnit.id,
          unit_name: assignment.organizationalUnit.name,
          position_id: assignment.position.id,
          position_name: assignment.position.name,
          started_at: assignment.startedAt,
          ended_at: assignment.endedAt,
          is_primary: assignment.isPrimary,
          type: assignment.type,
          manager_assignment_id: assignment.managerAssignmentId,
          manager_name: assignment.manager?.fullName ?? '',
          roles: roles.map((grant) => ({
            id: grant.id,
            code: grant.systemRole.code,
            name: grant.systemRole.name,
            scope_type: grant.scopeType === 'GLOBAL' ? 'ORGANIZATION' : grant.scopeType,
            valid_from: grant.validFrom,
            valid_until: grant.validUntil,
            revoked_at: grant.revokedAt,
          })),
        };
      }),
    };
  });
}

export async function loadProvisioning(path: string, signal?: AbortSignal) {
  const data = await api<{ organizationalUnits: (Reference & { positionIds: string[] })[]; positions: Reference[] }>(
    path,
    'GET',
    undefined,
    { signal },
  );
  return {
    units: data.organizationalUnits.map((item) => ({ ...item, status: 'ACTIVE' })),
    positions: data.positions.map((item) => ({ ...item, status: 'ACTIVE' })),
  };
}

export async function saveAssignment(input: {
  userId: string;
  unitId: string;
  positionId: string;
  isPrimary: boolean;
  managerAssignmentId?: string;
}) {
  const result = await api<{ data: { id: string } }>(
    'employee-assignments/' + (input.isPrimary ? 'primary' : 'concurrent'),
    'POST',
    { userId: input.userId, organizationalUnitId: input.unitId, positionId: input.positionId },
  );
  if (input.managerAssignmentId) {
    await api('employee-assignments/' + result.data.id + '/manager', 'PATCH', {
      managerAssignmentId: input.managerAssignmentId,
    });
  }
  return result.data;
}
