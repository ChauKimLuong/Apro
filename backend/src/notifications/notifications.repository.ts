import { Injectable } from '@nestjs/common';
import { AuthorizationRepository } from '../authorization/authorization.repository';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class NotificationsRepository {
  constructor(
    private readonly database: DatabaseService,
    private readonly authorization: AuthorizationRepository,
  ) {}

  listMine(userId: string, actorAssignmentId: string) {
    return this.database.$transaction(
      async (tx) => {
        const canRead = await this.authorization.isActiveAssignmentForUser(
          userId,
          actorAssignmentId,
          tx,
        );
        if (!canRead) return { kind: 'forbidden' } as const;

        const items = await tx.notification.findMany({
          where: { recipientAssignmentId: actorAssignmentId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: {
            id: true,
            requestId: true,
            approvalTaskId: true,
            request: {
              select: {
                templateRevision: { select: { name: true } },
                requester: { select: { user: { select: { fullName: true } } } },
              },
            },
            task: {
              select: {
                assigneeAssignmentId: true,
                delegationId: true,
                dueAt: true,
                status: true,
              },
            },
            type: true,
            title: true,
            message: true,
            createdAt: true,
            readAt: true,
          },
        });

        return {
          kind: 'found',
          items: items.map(({ task, request, ...item }) => ({
            templateName: request.templateRevision.name,
            requesterName: request.requester.user.fullName,
            dueAt: task?.dueAt ?? null,
            ...(task && task.assigneeAssignmentId !== actorAssignmentId
              ? { ...item, canOpenTask: false }
              : task?.delegationId && task.status !== 'CANCELLED'
                ? { ...item, delegated: true }
                : item),
          })),
        } as const;
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  markRead(notificationId: string, userId: string, actorAssignmentId: string) {
    return this.database.$transaction(
      async (tx) => {
        const canRead = await this.authorization.isActiveAssignmentForUser(
          userId,
          actorAssignmentId,
          tx,
        );
        if (!canRead) return { kind: 'forbidden' } as const;

        const target = {
          id: notificationId,
          recipientAssignmentId: actorAssignmentId,
        };
        const select = { id: true, readAt: true } as const;
        const [updated] = await tx.notification.updateManyAndReturn({
          where: { ...target, readAt: null },
          data: { readAt: new Date() },
          select,
        });

        const notification =
          updated ??
          (await tx.notification.findFirst({ where: target, select }));
        if (!notification?.readAt) return { kind: 'not_found' } as const;

        return {
          kind: 'read',
          notification: { id: notification.id, readAt: notification.readAt },
        } as const;
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
}
