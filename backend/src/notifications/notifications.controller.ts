import { Controller, Get, Header, Req, UseGuards } from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth-session';
import { AuthSessionGuard } from '../auth/guards/auth-session.guard';
import { readActorAssignmentId } from '../authorization/assignment-context';
import { NotificationsService } from './notifications.service';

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
}
