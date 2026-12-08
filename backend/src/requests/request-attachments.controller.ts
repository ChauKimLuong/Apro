import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Req,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { PickType } from '@nestjs/mapped-types';
import { FilesInterceptor } from '@nestjs/platform-express';
import type { AuthenticatedRequest } from '../auth/auth-session';
import { AuthSessionGuard } from '../auth/guards/auth-session.guard';
import { readActorAssignmentId } from '../authorization/assignment-context';
import {
  attachmentUploadLimits,
  maxAttachmentCount,
  prepareAttachments,
  type IncomingAttachment,
} from '../common/files/request-attachment';
import { createValidationPipe } from '../common/pipes/app-validation.pipe';
import { CreateRequestDraftDto } from './dto/create-request-draft.dto';
import { SubmitNewRequestDto } from './dto/submit-new-request.dto';
import { UpdateRequestDraftDto } from './dto/update-request-draft.dto';
import { RequestAttachmentsService } from './request-attachments.service';
import { RequestsService } from './requests.service';

class AttachmentDraftVersionDto extends PickType(UpdateRequestDraftDto, [
  'expectedDraftVersion',
] as const) {}

const idPipe = new ParseUUIDPipe({
  version: '4',
  exceptionFactory: () =>
    new BadRequestException('Vui lòng mở lại đơn hoặc chọn lại tệp đính kèm.'),
});
const validateBody = createValidationPipe();
const UploadFiles = FilesInterceptor('files', maxAttachmentCount, {
  limits: attachmentUploadLimits,
});

async function parsePayload<T extends object>(
  payload: unknown,
  metatype: new () => T,
): Promise<T> {
  let parsed: unknown;
  try {
    if (typeof payload === 'string') parsed = JSON.parse(payload);
  } catch {
    /* Handled by the object check below. */
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new BadRequestException(
      'Dữ liệu gửi cùng tệp đính kèm không hợp lệ.',
    );
  }
  return (await validateBody.transform(parsed, {
    type: 'body',
    metatype,
  })) as T;
}

@Controller('requests')
@UseGuards(AuthSessionGuard)
export class RequestAttachmentsController {
  constructor(
    private readonly attachments: RequestAttachmentsService,
    private readonly requests: RequestsService,
  ) {}

  @Post('drafts-with-attachments')
  @UseInterceptors(UploadFiles)
  async createDraft(
    @Body('payload') payload: unknown,
    @UploadedFiles() files: IncomingAttachment[] | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.requests.createDraft(
      await parsePayload(payload, CreateRequestDraftDto),
      request.authUser.id,
      readActorAssignmentId(request),
      prepareAttachments(files),
    );
  }

  @Post('submit-with-attachments')
  @UseInterceptors(UploadFiles)
  async submit(
    @Body('payload') payload: unknown,
    @UploadedFiles() files: IncomingAttachment[] | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.requests.submitNewRequest(
      await parsePayload(payload, SubmitNewRequestDto),
      request.authUser.id,
      readActorAssignmentId(request),
      prepareAttachments(files),
    );
  }

  @Post(':requestId/attachments')
  @UseInterceptors(UploadFiles)
  async upload(
    @Param('requestId', idPipe) requestId: string,
    @Body('payload') payload: unknown,
    @UploadedFiles() files: IncomingAttachment[] | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    const { expectedDraftVersion } = await parsePayload(
      payload,
      AttachmentDraftVersionDto,
    );
    return this.attachments.upload(
      requestId,
      expectedDraftVersion,
      request.authUser.id,
      readActorAssignmentId(request),
      files,
    );
  }

  @Delete(':requestId/attachments/:attachmentId')
  archive(
    @Param('requestId', idPipe) requestId: string,
    @Param('attachmentId', idPipe) attachmentId: string,
    @Body() input: AttachmentDraftVersionDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.attachments.archive(
      requestId,
      attachmentId,
      input.expectedDraftVersion,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Get(':requestId/attachments/:attachmentId')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  downloadDraftFile(
    @Param('requestId', idPipe) requestId: string,
    @Param('attachmentId', idPipe) attachmentId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.attachments.download(
      requestId,
      attachmentId,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Get(':requestId/submissions/:round/attachments/:attachmentId')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  downloadSubmittedFile(
    @Param('requestId', idPipe) requestId: string,
    @Param('round', ParseIntPipe) round: number,
    @Param('attachmentId', idPipe) attachmentId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    if (!Number.isSafeInteger(round) || round < 1 || round > 2_147_483_647) {
      throw new BadRequestException('Vui lòng chọn lại lần gửi cần xem.');
    }
    return this.attachments.download(
      requestId,
      attachmentId,
      request.authUser.id,
      readActorAssignmentId(request),
      round,
    );
  }
}
