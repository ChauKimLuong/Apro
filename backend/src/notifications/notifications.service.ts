import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { NotificationsRepository } from './notifications.repository';

function notificationAssignmentUnavailable() {
  return new ForbiddenException({
    statusCode: 403,
    code: 'NOTIFICATION_ASSIGNMENT_UNAVAILABLE',
    message: 'Vui lòng chọn lại phân công đang thao tác.',
  });
}

@Injectable()
export class NotificationsService {
  constructor(private readonly notifications: NotificationsRepository) {}

  async listMine(userId: string, actorAssignmentId: string) {
    const result = await this.notifications.listMine(userId, actorAssignmentId);
    if (result.kind === 'forbidden') throw notificationAssignmentUnavailable();

    return {
      data: result.items,
      unreadCount: result.items.filter(({ readAt }) => readAt === null).length,
    };
  }

  async markRead(
    notificationId: string,
    userId: string,
    actorAssignmentId: string,
  ) {
    const result = await this.notifications.markRead(
      notificationId,
      userId,
      actorAssignmentId,
    );
    if (result.kind === 'forbidden') throw notificationAssignmentUnavailable();
    if (result.kind === 'not_found') {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOTIFICATION_NOT_FOUND',
        message: 'Không tìm thấy thông báo. Vui lòng tải lại danh sách.',
      });
    }

    return {
      message: 'Đã đánh dấu thông báo là đã đọc.',
      data: result.notification,
    };
  }
}
