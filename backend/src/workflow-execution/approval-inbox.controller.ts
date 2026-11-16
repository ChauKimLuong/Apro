import {
  BadRequestException,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth-session';
import { AuthSessionGuard } from '../auth/guards/auth-session.guard';
import { readActorAssignmentId } from '../authorization/assignment-context';
import { ApprovalInboxService } from './approval-inbox.service';

const taskIdPipe = new ParseUUIDPipe({
  version: '4',
  exceptionFactory: () =>
    new BadRequestException({
      statusCode: 400,
      code: 'INVALID_APPROVAL_TASK_ID',
      message: 'Vui lòng mở lại nhiệm vụ từ hàng chờ duyệt.',
    }),
});

@Controller('approval-tasks')
@UseGuards(AuthSessionGuard)
export class ApprovalInboxController {
  constructor(private readonly inbox: ApprovalInboxService) {}

  @Get('inbox')
  @Header('Cache-Control', 'no-store')
  list(@Req() request: AuthenticatedRequest) {
    return this.inbox.list(request.authUser.id, readActorAssignmentId(request));
  }

  @Get(':taskId')
  @Header('Cache-Control', 'no-store')
  getDetail(
    @Param('taskId', taskIdPipe) taskId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.inbox.getDetail(
      taskId,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }
}
