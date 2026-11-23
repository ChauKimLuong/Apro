import {
  BadRequestException,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth-session';
import { AuthSessionGuard } from '../auth/guards/auth-session.guard';
import { readActorAssignmentId } from '../authorization/assignment-context';
import { NotificationsService } from './notifications.service';

const notificationIdPipe = new ParseUUIDPipe({
  version: '4',
  exceptionFactory: () =>
    new BadRequestException({
      statusCode: 400,
      code: 'INVALID_NOTIFICATION_ID',
      message: 'Vui lòng mở lại thông báo từ danh sách.',
    }),
});

@Controller('notifications')
@UseGuards(AuthSessionGuard)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  listMine(@Req() request: AuthenticatedRequest) {
    return this.notifications.listMine(
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Patch(':notificationId/read')
  @Header('Cache-Control', 'no-store')
  markRead(
    @Param('notificationId', notificationIdPipe) notificationId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.notifications.markRead(
      notificationId,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }
}
