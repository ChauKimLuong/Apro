import { Actor } from '@/features/auth/types';
export const can = (a: Actor | undefined, p: string, unit?: string) =>
  p === 'INBOX_VIEW'
    ? Boolean(a?.hasDelegatedTasks || a?.permissions.REQUEST_APPROVE?.length)
    : unit === undefined
      ? !!a?.permissions[p]?.length
      : !!a?.permissions[p]?.some(
          (scope) => scope === 'ORGANIZATION' || (scope === 'ORGANIZATIONAL_UNIT' && unit === a.unitId),
        );
