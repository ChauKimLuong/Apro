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
            type: true,
            title: true,
            message: true,
            createdAt: true,
            readAt: true,
          },
        });

        return { kind: 'found', items } as const;
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
}
