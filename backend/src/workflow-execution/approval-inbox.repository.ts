import { Injectable } from '@nestjs/common';
import { AuthorizationRepository } from '../authorization/authorization.repository';
import { collectOrganizationalBranchIds } from '../authorization/organizational-branch';
import { DatabaseService } from '../database/database.service';
import type { Prisma } from '../generated/prisma/client';

const approvalInboxSelect = {
  id: true,
  requestId: true,
  dueAt: true,
  stepRun: {
    select: {
      step: { select: { stepIndex: true, name: true } },
      request: {
        select: {
          submittedAt: true,
          templateRevision: { select: { name: true } },
          requester: {
            select: {
              user: { select: { fullName: true } },
              organizationalUnit: { select: { name: true } },
            },
          },
        },
      },
    },
  },
} satisfies Prisma.ApprovalTaskSelect;

@Injectable()
export class ApprovalInboxRepository {
  constructor(
    private readonly database: DatabaseService,
    private readonly authorization: AuthorizationRepository,
  ) {}

  list(userId: string, actorAssignmentId: string) {
    return this.database.$transaction(
      async (tx) => {
        const grants = await this.authorization.findAssignmentPermissionScopes(
          userId,
          actorAssignmentId,
          'REQUEST_APPROVE',
          tx,
        );
        const [grant] = grants;
        if (!grant) return null;

        const requesterScope = grants.some(
          ({ scopeType }) => scopeType === 'GLOBAL',
        )
          ? {}
          : {
              organizationalUnitId: {
                in: await collectOrganizationalBranchIds(
                  tx,
                  grant.employeeAssignment.organizationalUnitId,
                ),
              },
            };

        return tx.approvalTask.findMany({
          where: {
            assigneeAssignmentId: actorAssignmentId,
            assigneeUserId: userId,
            status: 'PENDING',
            stepRun: {
              status: 'RUNNING',
              request: { status: 'PENDING', requester: requesterScope },
            },
          },
          orderBy: [
            { dueAt: { sort: 'asc', nulls: 'last' } },
            { createdAt: 'asc' },
            { id: 'asc' },
          ],
          select: approvalInboxSelect,
        });
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
}
