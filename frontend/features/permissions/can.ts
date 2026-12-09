import { Actor } from '@/features/auth/types';
export const can = (a: Actor | undefined, p: string, unit?: string) =>
  unit === undefined
    ? !!a?.permissions[p]?.length
    : !!a?.permissions[p]?.some(
        (scope) =>
          scope === 'ORGANIZATION' || (scope === 'ORGANIZATIONAL_UNIT' && unit === a.unitId),
      );
