import { ForbiddenException, Injectable } from '@nestjs/common';
import { NotificationsRepository } from './notifications.repository';

@Injectable()
export class NotificationsService {
  constructor(private readonly notifications: NotificationsRepository) {}

  async listMine(userId: string, actorAssignmentId: string) {
    const result = await this.notifications.listMine(userId, actorAssignmentId);
    if (result.kind === 'forbidden') {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'NOTIFICATION_ASSIGNMENT_UNAVAILABLE',
        message: 'Vui lòng chọn lại phân công đang thao tác.',
      });
    }

    return {
      data: result.items,
      unreadCount: result.items.filter(({ readAt }) => readAt === null).length,
    };
  }
}
