import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth-session';
import { AuthSessionGuard } from '../auth/guards/auth-session.guard';
import { readActorAssignmentId } from '../authorization/assignment-context';
import { ApprovalInboxService } from './approval-inbox.service';
import { ApproveTaskDto } from './dto/approve-task.dto';
import { RejectTaskDto } from './dto/reject-task.dto';
import { RequestRevisionDto } from './dto/request-revision.dto';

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

  @Get('handled')
  @Header('Cache-Control', 'no-store')
  handled(@Req() request: AuthenticatedRequest) {
    return this.inbox.list(
      request.authUser.id,
      readActorAssignmentId(request),
      true,
    );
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

  @Get(':taskId/attachments/:attachmentId')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  downloadAttachment(
    @Param('taskId', taskIdPipe) taskId: string,
    @Param('attachmentId', taskIdPipe) attachmentId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.inbox.downloadAttachment(
      taskId,
      attachmentId,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Post(':taskId/approve')
  @HttpCode(200)
  approve(
    @Param('taskId', taskIdPipe) taskId: string,
    @Body() input: ApproveTaskDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.inbox.approve(
      taskId,
      input,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Post(':taskId/request-revision')
  @HttpCode(200)
  requestRevision(
    @Param('taskId', taskIdPipe) taskId: string,
    @Body() input: RequestRevisionDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.inbox.requestRevision(
      taskId,
      input,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Post(':taskId/reject')
  @HttpCode(200)
  reject(
    @Param('taskId', taskIdPipe) taskId: string,
    @Body() input: RejectTaskDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.inbox.reject(
      taskId,
      input,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }
}
