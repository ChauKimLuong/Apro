import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth-session';
import { AuthSessionGuard } from '../auth/guards/auth-session.guard';
import { readActorAssignmentId } from '../authorization/assignment-context';
import { CreateWorkflowStepDto } from './dto/create-workflow-step.dto';
import { CreateWorkflowDto } from './dto/create-workflow.dto';
import { ListWorkflowsQueryDto } from './dto/list-workflows-query.dto';
import { WorkflowsService } from './workflows.service';

const workflowIdPipe = new ParseUUIDPipe({
  version: '4',
  exceptionFactory: () =>
    new BadRequestException({
      statusCode: 400,
      code: 'INVALID_WORKFLOW_ID',
      message: 'Vui lòng chọn lại quy trình từ danh sách.',
    }),
});

@Controller('workflows')
@UseGuards(AuthSessionGuard)
export class WorkflowsController {
  constructor(private readonly workflows: WorkflowsService) {}

  @Get()
  list(
    @Query() query: ListWorkflowsQueryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.workflows.list(
      query.formTemplateId,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Get(':workflowId')
  getDetail(
    @Param('workflowId', workflowIdPipe) workflowId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.workflows.getDetail(
      workflowId,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Post(':workflowId/steps')
  addStep(
    @Param('workflowId', workflowIdPipe) workflowId: string,
    @Body() body: CreateWorkflowStepDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.workflows.addStep(
      workflowId,
      body,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Post()
  createDraft(
    @Body() body: CreateWorkflowDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.workflows.createDraft(
      body,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }
}
