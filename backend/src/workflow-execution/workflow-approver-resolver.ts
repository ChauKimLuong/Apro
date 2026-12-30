import { Injectable } from '@nestjs/common';
import { AuthorizationRepository } from '../authorization/authorization.repository';
import type { Prisma, StepMode } from '../generated/prisma/client';
import type { ApproverRule } from '../workflows/workflow-approvers';

const candidateSelect = {
  id: true,
  userId: true,
  organizationalUnitId: true,
} as const;
type Candidate = Prisma.EmployeeAssignmentGetPayload<{
  select: typeof candidateSelect;
}>;
type Requester = Candidate & { managerAssignmentId: string | null };

@Injectable()
export class WorkflowApproverResolver {
  constructor(private readonly authorization: AuthorizationRepository) {}

  async resolve(
    tx: Prisma.TransactionClient,
    rules: ApproverRule[],
    mode: StepMode,
    requesterAssignmentId: string,
    at: Date,
  ) {
    const requester = await tx.employeeAssignment.findUniqueOrThrow({
      where: { id: requesterAssignmentId },
      select: { ...candidateSelect, managerAssignmentId: true },
    });
    const unitIds = (
      await this.authorization.listAssignmentUnitAncestors(requester.id, tx)
    ).map(({ id }) => id);
    const permissionByAssignment = new Map<string, boolean>();
    const assigneesByUser = new Map<string, Candidate>();
    const issues: string[] = [];

    for (const rule of rules) {
      let hasCandidates = false;
      const eligibleFor = async (target: ApproverRule) => {
        const candidates = await this.findCandidates(
          tx,
          target,
          requester,
          unitIds,
          at,
        );
        hasCandidates ||= candidates.length > 0;
        const eligible: Candidate[] = [];
        for (const candidate of candidates) {
          let allowed = permissionByAssignment.get(candidate.id);
          if (allowed === undefined) {
            allowed = await this.authorization.hasPermissionForUnit(
              candidate.userId,
              candidate.id,
              'REQUEST_APPROVE',
              requester.organizationalUnitId,
              tx,
            );
            permissionByAssignment.set(candidate.id, allowed);
          }
          if (allowed) eligible.push(candidate);
        }

        return eligible;
      };
      let eligible = await eligibleFor(rule);
      if (
        !eligible.length &&
        rule.type === 'DIRECT_MANAGER' &&
        rule.fallbackAssignmentId
      ) {
        eligible = await eligibleFor({
          type: 'ASSIGNMENT',
          assignmentId: rule.fallbackAssignmentId,
        });
      }
      if (rule.type === 'POSITION') {
        const nearest = unitIds.find((id) =>
          eligible.some((candidate) => candidate.organizationalUnitId === id),
        );
        eligible = eligible.filter(
          (candidate) => candidate.organizationalUnitId === nearest,
        );
      }

      if (!eligible.length) {
        issues.push(
          'Quy tắc ' +
            (rules.indexOf(rule) + 1) +
            ' · ' +
            missingApproverReason(rule, requester, hasCandidates),
        );
      }
      for (const candidate of eligible) {
        if (!assigneesByUser.has(candidate.userId)) {
          assigneesByUser.set(candidate.userId, candidate);
        }
      }
    }

    const assignees = [...assigneesByUser.values()];
    const blocked =
      assignees.length === 0 || (mode === 'ALL' && issues.length > 0);
    return { assignees, blocked, issues };
  }

  private async findCandidates(
    tx: Prisma.TransactionClient,
    rule: ApproverRule,
    requester: Requester,
    unitIds: string[],
    at: Date,
  ) {
    const target = await this.ruleTarget(tx, rule, requester, unitIds, at);
    if (!target) return [];

    return tx.employeeAssignment.findMany({
      where: { ...target, userId: { not: requester.userId } },
      select: candidateSelect,
      orderBy: [{ isPrimary: 'desc' }, { id: 'asc' }],
    });
  }

  private async ruleTarget(
    tx: Prisma.TransactionClient,
    rule: ApproverRule,
    requester: Requester,
    unitIds: string[],
    at: Date,
  ): Promise<Prisma.EmployeeAssignmentWhereInput | null> {
    switch (rule.type) {
      case 'DIRECT_MANAGER':
        return requester.managerAssignmentId
          ? { id: requester.managerAssignmentId }
          : null;
      case 'MANAGER_LEVEL': {
        const id = await findManagerAtLevel(tx, requester, rule.level);
        return id ? { id } : null;
      }
      case 'ASSIGNMENT':
        return { id: rule.assignmentId };
      case 'POSITION':
        return {
          positionId: rule.positionId,
          organizationalUnitId: { in: unitIds },
        };
      case 'ROLE': {
        const grant = {
          systemRoleId: rule.roleId,
          systemRole: { isActive: true },
          revokedAt: null,
          validFrom: { lte: at },
          OR: [{ validUntil: null }, { validUntil: { gt: at } }],
        } satisfies Prisma.RoleAssignmentWhereInput;
        return {
          OR: [
            { roleAssignments: { some: { ...grant, scopeType: 'GLOBAL' } } },
            {
              organizationalUnitId: { in: unitIds },
              roleAssignments: {
                some: { ...grant, scopeType: 'ORGANIZATIONAL_UNIT' },
              },
            },
          ],
        };
      }
    }
  }
}

function missingApproverReason(
  rule: ApproverRule,
  requester: Requester,
  hasCandidates: boolean,
) {
  return hasCandidates
    ? 'Không có người đủ quyền duyệt trong đơn vị của người gửi.'
    : rule.type === 'DIRECT_MANAGER' && !requester.managerAssignmentId
      ? 'Người gửi chưa có quản lý trực tiếp. Kiểm tra phân công dự phòng.'
      : 'Không có phân công phù hợp khác người gửi.';
}
async function findManagerAtLevel(
  tx: Prisma.TransactionClient,
  requester: Requester,
  level: number,
) {
  const seen = new Set([requester.id]);
  let managerId = requester.managerAssignmentId;
  let depth = 1;
  while (managerId && !seen.has(managerId)) {
    if (depth === level) return managerId;
    seen.add(managerId);
    const manager: { managerAssignmentId: string | null } | null =
      await tx.employeeAssignment.findUnique({
        where: { id: managerId },
        select: { managerAssignmentId: true },
      });
    managerId = manager?.managerAssignmentId ?? null;
    depth++;
  }
  return null;
}
