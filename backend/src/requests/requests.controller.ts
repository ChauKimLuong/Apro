import {
  BadRequestException,
  Body,
  Controller,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth-session';
import { AuthSessionGuard } from '../auth/guards/auth-session.guard';
import { readActorAssignmentId } from '../authorization/assignment-context';
import { CreateRequestDraftDto } from './dto/create-request-draft.dto';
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
  constructor(private readonly requests: RequestsService) {}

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
}
