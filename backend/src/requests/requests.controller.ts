import { Body, Controller, Post, Req, UseGuards } from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth-session';
import { AuthSessionGuard } from '../auth/guards/auth-session.guard';
import { readActorAssignmentId } from '../authorization/assignment-context';
import { CreateRequestDraftDto } from './dto/create-request-draft.dto';
import { RequestsService } from './requests.service';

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
}
