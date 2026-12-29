import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth-session';
import { AuthSessionGuard } from '../auth/guards/auth-session.guard';
import { readActorAssignmentId } from '../authorization/assignment-context';
import { CreateFormTemplateDto } from './dto/create-form-template.dto';
import {
  SaveFormTemplateWorkingDraftDto,
  StartFormTemplateWorkingDraftDto,
} from './dto/form-template-working-draft.dto';
import { ReviewFormTemplateDto } from './dto/review-form-template.dto';
import { SubmitFormTemplateDraftDto } from './dto/submit-form-template-draft.dto';
import { UpdateFormTemplateDraftDto } from './dto/update-form-template-draft.dto';
import { FormTemplatesService } from './form-templates.service';
import {
  FormCreateGuard,
  FormUpdateGuard,
} from './guards/form-assignment-permission.guard';

type FormActorRequest = AuthenticatedRequest & {
  actorAssignmentId: string;
};

const draftIdPipe = new ParseUUIDPipe({
  version: '4',
  exceptionFactory: () =>
    new BadRequestException({
      statusCode: 400,
      code: 'INVALID_FORM_TEMPLATE_ID',
      message: 'Vui lòng chọn lại mẫu biểu từ danh sách.',
    }),
});

function parseTemplateVersion(value: unknown): number {
  const version =
    typeof value === 'string' && /^\d{1,10}$/.test(value) ? Number(value) : 0;
  if (version < 1 || version > 2_147_483_647) {
    throw new BadRequestException({
      statusCode: 400,
      code: 'INVALID_FORM_TEMPLATE_VERSION',
      message: 'Vui lòng chọn lại phiên bản mẫu biểu từ danh sách.',
    });
  }
  return version;
}

@Controller('form-templates')
export class FormTemplatesController {
  constructor(private readonly forms: FormTemplatesService) {}

  @Get('presets')
  @UseGuards(AuthSessionGuard, FormCreateGuard)
  listPresets() {
    return this.forms.listPresets();
  }

  @Get('target-units')
  @UseGuards(AuthSessionGuard, FormCreateGuard)
  listTargetUnits(@Req() request: FormActorRequest) {
    return this.forms.listTargetUnits(request.actorAssignmentId);
  }

  @Get('drafts')
  @UseGuards(AuthSessionGuard, FormCreateGuard)
  listDrafts(@Req() request: FormActorRequest) {
    return this.forms.listDrafts(request.actorAssignmentId);
  }

  @Get('active')
  @UseGuards(AuthSessionGuard)
  listActiveTemplates(@Req() request: AuthenticatedRequest) {
    return this.forms.listActiveTemplates(
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Get('library-usage')
  @UseGuards(AuthSessionGuard)
  listLibraryUsage(@Req() request: AuthenticatedRequest) {
    return this.forms.listLibraryUsage(
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Get('manage')
  @UseGuards(AuthSessionGuard)
  listManagedTemplates(@Req() request: AuthenticatedRequest) {
    return this.forms.listManagedTemplates(
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Post('manage/:id/working-draft')
  @UseGuards(AuthSessionGuard)
  startWorkingDraft(
    @Param('id', draftIdPipe) id: string,
    @Body() body: StartFormTemplateWorkingDraftDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.forms.startWorkingDraft(
      id,
      body.expectedBaseVersion,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Get('manage/:id/working-draft')
  @UseGuards(AuthSessionGuard)
  getWorkingDraft(
    @Param('id', draftIdPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.forms.getWorkingDraft(
      id,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Delete('manage/:id/working-draft')
  @UseGuards(AuthSessionGuard)
  deleteWorkingDraft(
    @Param('id', draftIdPipe) id: string,
    @Query('expectedVersion') version: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.forms.deleteWorkingDraft(
      id,
      parseTemplateVersion(version),
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Put('manage/:id/working-draft')
  @UseGuards(AuthSessionGuard)
  saveWorkingDraft(
    @Param('id', draftIdPipe) id: string,
    @Body() body: SaveFormTemplateWorkingDraftDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.forms.saveWorkingDraft(
      id,
      body,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Post('manage/:id/working-draft/submit')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthSessionGuard)
  submitWorkingDraft(
    @Param('id', draftIdPipe) id: string,
    @Body() body: SubmitFormTemplateDraftDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.forms.submitWorkingDraft(
      id,
      body.expectedVersion,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Post('manage/:id/working-draft/publish')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthSessionGuard)
  publishWorkingDraft(
    @Param('id', draftIdPipe) id: string,
    @Body() body: SubmitFormTemplateDraftDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.forms.publishWorkingDraft(
      id,
      body.expectedVersion,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Get('manage/:id/history')
  @UseGuards(AuthSessionGuard)
  getManagedTemplateHistory(
    @Param('id', draftIdPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.forms.getManagedTemplateHistory(
      id,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Get('manage/:id/revisions')
  @UseGuards(AuthSessionGuard)
  listManagedTemplateRevisions(
    @Param('id', draftIdPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.forms.listManagedTemplateRevisions(
      id,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Get('manage/:id/revisions/:version')
  @UseGuards(AuthSessionGuard)
  getManagedTemplateRevision(
    @Param('id', draftIdPipe) id: string,
    @Param('version') version: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.forms.getManagedTemplateRevision(
      id,
      parseTemplateVersion(version),
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Get('active/:id')
  @UseGuards(AuthSessionGuard)
  getActiveTemplate(
    @Param('id', draftIdPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.forms.getActiveTemplate(
      id,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Patch(':id/deactivate')
  @UseGuards(AuthSessionGuard)
  deactivateTemplate(
    @Param('id', draftIdPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.forms.deactivateTemplate(
      id,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Patch(':id/reactivate')
  @UseGuards(AuthSessionGuard)
  reactivateTemplate(
    @Param('id', draftIdPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.forms.reactivateTemplate(
      id,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Get('review-queue')
  @UseGuards(AuthSessionGuard)
  listReviewQueue(@Req() request: AuthenticatedRequest) {
    return this.forms.listReviewQueue(
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Get('review-queue/:id')
  @UseGuards(AuthSessionGuard)
  getReviewDraft(
    @Param('id', draftIdPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.forms.getReviewDraft(
      id,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Post(':id/review')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthSessionGuard)
  reviewDraft(
    @Param('id', draftIdPipe) id: string,
    @Body() body: ReviewFormTemplateDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.forms.reviewDraft(
      id,
      body,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Get('drafts/:id')
  @UseGuards(AuthSessionGuard, FormCreateGuard)
  getDraft(
    @Param('id', draftIdPipe) id: string,
    @Req() request: FormActorRequest,
  ) {
    return this.forms.getDraft(
      id,
      request.actorAssignmentId,
      request.authUser.id,
    );
  }

  @Delete('drafts/:id')
  @UseGuards(AuthSessionGuard, FormUpdateGuard)
  deleteInitialDraft(
    @Param('id', draftIdPipe) id: string,
    @Query('expectedVersion') version: string,
    @Req() request: FormActorRequest,
  ) {
    return this.forms.deleteInitialDraft(
      id,
      parseTemplateVersion(version),
      request.actorAssignmentId,
    );
  }

  @Put('drafts/:id')
  @UseGuards(AuthSessionGuard, FormUpdateGuard)
  updateDraft(
    @Param('id', draftIdPipe) id: string,
    @Body() body: UpdateFormTemplateDraftDto,
    @Req() request: FormActorRequest,
  ) {
    return this.forms.updateDraft(
      id,
      body,
      request.actorAssignmentId,
      request.authUser.id,
    );
  }

  @Post('drafts/:id/submit')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthSessionGuard, FormCreateGuard)
  submitDraft(
    @Param('id', draftIdPipe) id: string,
    @Body() body: SubmitFormTemplateDraftDto,
    @Req() request: FormActorRequest,
  ) {
    return this.forms.submitDraft(
      id,
      body.expectedVersion,
      request.actorAssignmentId,
    );
  }

  @Post('drafts/:id/publish')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthSessionGuard, FormCreateGuard)
  publishInitialDraft(
    @Param('id', draftIdPipe) id: string,
    @Body() body: SubmitFormTemplateDraftDto,
    @Req() request: FormActorRequest,
  ) {
    return this.forms.publishInitialDraft(
      id,
      body.expectedVersion,
      request.authUser.id,
      request.actorAssignmentId,
    );
  }

  @Post()
  @UseGuards(AuthSessionGuard, FormCreateGuard)
  createDraft(
    @Body() body: CreateFormTemplateDto,
    @Req() request: FormActorRequest,
  ) {
    return this.forms.createDraft(body, request.actorAssignmentId);
  }
}
