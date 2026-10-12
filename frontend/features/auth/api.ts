import { api, setApiAssignment } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import type { Assignment, Session } from './types';

type Account = { id: string; email: string; fullName: string; mustChangePassword?: boolean };
type AssignmentRecord = {
  id: string;
  organizationalUnit: { id: string; name: string };
  position: { name: string };
  isPrimary: boolean;
  canAct: boolean;
};
type Access = {
  assignmentId: string;
  roles: {
    code: string;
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

export async function getSession(): Promise<Session> {
  const account = await api<Account>('auth/me', 'GET', undefined, independent);
  return {
    assignments: [], mustChangePassword: account.mustChangePassword,
    actor: { userId: account.id, email: account.email, fullName: account.fullName, assignmentId: '', unitId: '', unitName: '', positionName: '', permissions: {}, roles: [] },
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
