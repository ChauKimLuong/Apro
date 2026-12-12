import type { AuthorizationRepository } from '../authorization/authorization.repository';
import type { Prisma } from '../generated/prisma/client';

const identity = {
  userId: true,
  organizationalUnitId: true,
  user: { select: { fullName: true, employeeCode: true } },
  position: { select: { type: true, name: true } },
} as const;
export const delegationSelect = {
  id: true,
  ownerId: true,
  delegateId: true,
  startsAt: true,
  endsAt: true,
  owner: { select: identity },
  delegate: { select: identity },
} satisfies Prisma.ApprovalDelegationSelect;
type Schedule = Prisma.ApprovalDelegationGetPayload<{
  select: typeof delegationSelect;
}>;
export const historyFields = {
  delegatedAt: true,
  delegationSnapshot: true,
  delegation: { select: delegationSelect },
} as const;
export function describeDelegation(row: {
  delegatedAt: Date | null;
  delegationSnapshot: Prisma.JsonValue;
  delegation: Schedule | null;
}) {
  const d = row.delegation;
  if (!d) return {};
  const s = row.delegationSnapshot;
  const snapshot = s && typeof s === 'object' && !Array.isArray(s) ? s : {};
  return {
    delegatedBy:
      typeof snapshot.delegatedBy === 'string'
        ? snapshot.delegatedBy
        : d.owner.user.fullName,
    delegatedTo:
      typeof snapshot.delegatedTo === 'string'
        ? snapshot.delegatedTo
        : d.delegate.user.fullName,
    delegatedAt: row.delegatedAt,
  };
}
// The schedule controls new transfers. A transferred task remains assigned until resolved.
export async function mayActForOwner(
  tx: Prisma.TransactionClient,
  auth: AuthorizationRepository,
  d: Schedule,
  unit: string,
  decision: 'REQUEST_APPROVE' | 'REQUEST_REJECT' = 'REQUEST_APPROVE',
) {
  if (
    d.owner.userId === d.delegate.userId ||
    !(await auth.isActiveAssignmentForUser(d.delegate.userId, d.delegateId, tx))
  )
    return false;
  for (const code of ['TASK_DELEGATE', 'REQUEST_APPROVE'] as const) {
    if (
      !(await auth.hasPermissionForUnit(
        d.owner.userId,
        d.ownerId,
        code,
        unit,
        tx,
      ))
    )
      return false;
  }
  if (
    decision === 'REQUEST_REJECT' &&
    !(await auth.hasPermissionForUnit(
      d.owner.userId,
      d.ownerId,
      decision,
      unit,
      tx,
    ))
  )
    return false;
  if (
    d.owner.organizationalUnitId === d.delegate.organizationalUnitId &&
    ['MANAGER', 'LEADER', 'EXECUTIVE'].includes(d.delegate.position.type)
  )
    return true;
  return (
    (await auth.hasPermissionForUnit(
      d.delegate.userId,
      d.delegateId,
      'TASK_RECEIVE',
      unit,
      tx,
    )) ||
    (await auth.hasPermissionForUnit(
      d.delegate.userId,
      d.delegateId,
      'REQUEST_APPROVE',
      unit,
      tx,
    ))
  );
}
