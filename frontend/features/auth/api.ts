import { api, setApiAssignment } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import type { Assignment, Session } from './types';

type Account = { employeeCode?: string; id: string; email: string; fullName: string; mustChangePassword?: boolean };
type AssignmentRecord = {
  id: string;
  type: Assignment['type'];
  organizationalUnit: { id: string; name: string };
  position: { name: string };
  isPrimary: boolean;
  canAct: boolean;
};
type Access = {
  hasDelegatedTasks?:boolean;
  assignmentId: string;
  roles: {
    code: string;
    name: string;
    scopeType: 'GLOBAL' | 'ORGANIZATIONAL_UNIT';
    permissions: { code: string }[];
  }[];
};
const selectionKey = 'apro:assignment';
const independent = { unscoped: true };

export function applySession(session: Session | null) {
  const id = session?.actor.assignmentId || '';
  setApiAssignment(id);
  if (id) sessionStorage.setItem(selectionKey, id);
  else sessionStorage.removeItem(selectionKey);
}

export async function getSession(preferred?: string): Promise<Session> {
  const account = await api<Account>('auth/me', 'GET', undefined, independent);
  const [assignments, access] = account.mustChangePassword
    ? [{ data: [] }, { data: [] }]
    : await Promise.all([
        api<{ data: AssignmentRecord[] }>('employee-assignments/me', 'GET', undefined, independent),
        api<{ data: Access[] }>('employee-assignments/me/access', 'GET', undefined, independent),
      ]);
  const usable: Assignment[] = assignments.data.filter((a) => a.canAct).map((a) => ({
    id: a.id, unitId: a.organizationalUnit.id, unitName: a.organizationalUnit.name,
    positionName: a.position.name, isPrimary: a.isPrimary, type: a.type,
  }));
  const preferredId = preferred ?? sessionStorage.getItem(selectionKey);
  const selected = usable.find((a) => a.id === preferredId);
  if (preferred && !selected) throw new ApiError('Phân công này hiện không thể thao tác.', 403);
  const active = selected ?? usable.find((a) => a.isPrimary) ?? usable[0];
  const selectedAccess=access.data.find(item=>item.assignmentId===active?.id);
  const roles = selectedAccess?.roles ?? [];
  const permissions: Record<string, string[]> = {};
  for (const role of roles) {
    const scope = role.scopeType === 'GLOBAL' ? 'ORGANIZATION' : role.scopeType;
    for (const { code } of role.permissions) {
      (permissions[code] ??= []).push(scope);
    }
  }
  return {
    assignments: usable,
    mustChangePassword: account.mustChangePassword,
    actor: {
      userId: account.id, employeeCode: account.employeeCode, email: account.email, fullName: account.fullName,
      assignmentId: active?.id ?? '', unitId: active?.unitId ?? '',
      unitName: active?.unitName ?? '', positionName: active?.positionName ?? 'Chưa có phân công',
      hasDelegatedTasks:!!selectedAccess?.hasDelegatedTasks, permissions, roles: [...new Set(roles.map((role) => role.name || role.code))],
    },
  };
}

export async function login(email: string, password: string) {
  await api('auth/login', 'POST', { email, password }, independent);
  applySession(null);
  return getSession();
}

export function register(_fullName: string, _email: string, _password: string) {
  throw new ApiError('Liên hệ quản trị viên để được cấp tài khoản Apro.', 400);
}
