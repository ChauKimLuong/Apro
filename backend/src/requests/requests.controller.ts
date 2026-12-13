import { ListAuditDto } from './dto/list-audit.dto';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { AuthenticatedRequest } from '../auth/auth-session';
import { AuthSessionGuard } from '../auth/guards/auth-session.guard';
import { readActorAssignmentId } from '../authorization/assignment-context';
import { RequestAiFillDto } from './ai/request-ai-fill.dto';
import { RequestAiFillService } from './ai/request-ai-fill.service';
import { CancelRequestDto } from './dto/cancel-request.dto';
import { CreateRequestDraftDto } from './dto/create-request-draft.dto';
import { SubmitRequestDraftDto } from './dto/submit-request-draft.dto';
import { SubmitNewRequestDto } from './dto/submit-new-request.dto';
import { UpdateRequestDraftDto } from './dto/update-request-draft.dto';
import { RequestsService } from './requests.service';

const requestIdPipe = new ParseUUIDPipe({
  version: '4',
  exceptionFactory: () =>
    new BadRequestException({
      statusCode: 400,
      code: 'INVALID_REQUEST_ID',
      message: 'Vui lòng mở lại đơn từ danh sách.',
    }),
});

@Controller('requests')
@UseGuards(AuthSessionGuard)
export class RequestsController {
  constructor(
    private readonly requests: RequestsService,
    private readonly aiFill: RequestAiFillService,
  ) {}

  @Post('ai-fill')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Throttle({
    default: {
      limit: 5,
      ttl: 60_000,
      getTracker: (_request, context) =>
        context.switchToHttp().getRequest<AuthenticatedRequest>().authUser.id,
    },
  })
  async suggestValues(
    @Body() input: RequestAiFillDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return {
      data: await this.aiFill.suggest(
        input,
        request.authUser.id,
        readActorAssignmentId(request),
      ),
    };
  }

  @Post(':requestId/retry-approval')
  @HttpCode(200)
  retryApproval(
    @Param('requestId', requestIdPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.requests.retryApproval(
      id,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Get('drafts')
  @Header('Cache-Control', 'no-store')
  listDrafts(@Req() request: AuthenticatedRequest) {
    return this.requests.listDrafts(
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Get(':requestId/detail')
  @Header('Cache-Control', 'no-store')
  getDetail(
    @Param('requestId', requestIdPipe) requestId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.requests.getDetail(
      requestId,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Get(':requestId/draft')
  @Header('Cache-Control', 'no-store')
  getDraft(
    @Param('requestId', requestIdPipe) requestId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.requests.getDraft(
      requestId,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Get('submitted')
  @Header('Cache-Control', 'no-store')
  listSubmitted(@Req() request: AuthenticatedRequest) {
    return this.requests.listSubmitted(
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Get(':requestId/submitted')
  @Header('Cache-Control', 'no-store')
  getSubmitted(
    @Param('requestId', requestIdPipe) requestId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.requests.getSubmitted(
      requestId,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Get(':requestId/submissions/:round')
  @Header('Cache-Control', 'no-store')
  getSubmission(
    @Param('requestId', requestIdPipe) requestId: string,
    @Param('round', ParseIntPipe) round: number,
    @Req() request: AuthenticatedRequest,
  ) {
    if (!Number.isSafeInteger(round) || round < 1 || round > 2147483647) {
      throw new BadRequestException('Vui lòng chọn lại lần gửi cần xem.');
    }
    return this.requests.getSubmission(
      requestId,
      round,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Get(':requestId/progress')
  @Header('Cache-Control', 'no-store')
  getProgress(
    @Param('requestId', requestIdPipe) requestId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.requests.getProgress(
      requestId,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Get('audit-logs')
  @Header('Cache-Control', 'no-store')
  listAudit(
    @Query() query: ListAuditDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.requests.listAudit(
      query,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Get(':requestId/audit-logs')
  @Header('Cache-Control', 'no-store')
  async getAuditLogs(
    @Param('requestId') requestId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const reference = /^YC-[a-f0-9]{8}$/i.test(requestId)
      ? requestId.toUpperCase()
      : await requestIdPipe.transform(requestId, { type: 'param' });
    return this.requests.getAuditLogs(
      reference,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Post()
  createDraft(
    @Body() input: CreateRequestDraftDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.requests.createDraft(
      input,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Patch(':requestId/draft')
  saveDraft(
    @Param('requestId', requestIdPipe) requestId: string,
    @Body() input: UpdateRequestDraftDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.requests.saveDraft(
      requestId,
      input,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Post(':requestId/submit')
  @HttpCode(200)
  submitDraft(
    @Param('requestId', requestIdPipe) requestId: string,
    @Body() input: SubmitRequestDraftDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.requests.submitDraft(
      requestId,
      input,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Patch(':requestId/cancel')
  cancelRequest(
    @Param('requestId', requestIdPipe) requestId: string,
    @Body() input: CancelRequestDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.requests.cancelRequest(
      requestId,
      input.expectedStatus,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Post('submit')
  submitNewRequest(
    @Body() input: SubmitNewRequestDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.requests.submitNewRequest(
      input,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }
}
