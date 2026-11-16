import { Controller, Get, Header, Req, UseGuards } from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth-session';
import { AuthSessionGuard } from '../auth/guards/auth-session.guard';
import { readActorAssignmentId } from '../authorization/assignment-context';
import { ApprovalInboxService } from './approval-inbox.service';

@Controller('approval-tasks')
@UseGuards(AuthSessionGuard)
export class ApprovalInboxController {
  constructor(private readonly inbox: ApprovalInboxService) {}

  @Get('inbox')
  @Header('Cache-Control', 'no-store')
  list(@Req() request: AuthenticatedRequest) {
    return this.inbox.list(request.authUser.id, readActorAssignmentId(request));
  }
}
