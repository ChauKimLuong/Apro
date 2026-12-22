import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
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
import { CreateWorkflowStepDto } from './dto/create-workflow-step.dto';
import { CreateWorkflowDto } from './dto/create-workflow.dto';
import { ListWorkflowsQueryDto } from './dto/list-workflows-query.dto';
import { ReorderWorkflowStepsDto } from './dto/reorder-workflow-steps.dto';
import { UpdateWorkflowConditionsDto } from './dto/update-workflow-conditions.dto';
import { UpdateWorkflowStepDto } from './dto/update-workflow-step.dto';
import { SimulateWorkflowDto } from './dto/simulate-workflow.dto';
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

const workflowStepIdPipe = new ParseUUIDPipe({
  version: '4',
  exceptionFactory: () =>
    new BadRequestException({
      statusCode: 400,
      code: 'INVALID_WORKFLOW_STEP_ID',
      message: 'Vui lòng chọn lại bước duyệt trong quy trình.',
    }),
});

@Controller('workflows')
@UseGuards(AuthSessionGuard)
export class WorkflowsController {
  constructor(private readonly workflows: WorkflowsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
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

  @Get('role-options')
  @Header('Cache-Control', 'no-store')
  listRoleOptions(@Req() request: AuthenticatedRequest) {
    return this.workflows.listRoleOptions(
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Get(':workflowId')
  @Header('Cache-Control', 'no-store')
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

  @Post(':templateId/preview')
  preview(
    @Param('templateId', workflowIdPipe) id: string,
    @Body() body: SimulateWorkflowDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actor = readActorAssignmentId(req);
    return this.workflows.simulate(
      id,
      { values: body.values, requesterAssignmentId: actor },
      req.authUser.id,
      actor,
      true,
    );
  }
  @Post(':workflowId/simulate')
  @Header('Cache-Control', 'no-store')
  simulate(
    @Param('workflowId', workflowIdPipe) id: string,
    @Body() body: SimulateWorkflowDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.workflows.simulate(
      id,
      body,
      req.authUser.id,
      readActorAssignmentId(req),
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

  @Patch(':workflowId/steps/order')
  reorderSteps(
    @Param('workflowId', workflowIdPipe) workflowId: string,
    @Body() body: ReorderWorkflowStepsDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.workflows.changeStepOrder(
      workflowId,
      { reorder: body },
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Delete(':workflowId/steps/:stepId')
  removeStep(
    @Param('workflowId', workflowIdPipe) workflowId: string,
    @Param('stepId', workflowStepIdPipe) stepId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.workflows.changeStepOrder(
      workflowId,
      { deleteId: stepId },
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Patch(':workflowId/steps/:stepId')
  updateStep(
    @Param('workflowId', workflowIdPipe) workflowId: string,
    @Param('stepId', workflowStepIdPipe) stepId: string,
    @Body() body: UpdateWorkflowStepDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.workflows.updateStep(
      workflowId,
      stepId,
      body,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Patch(':workflowId/activate')
  activate(
    @Param('workflowId', workflowIdPipe) workflowId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.workflows.activate(
      workflowId,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Put(':workflowId/steps/:stepId/conditions')
  updateConditions(
    @Param('workflowId', workflowIdPipe) workflowId: string,
    @Param('stepId', workflowStepIdPipe) stepId: string,
    @Body() body: UpdateWorkflowConditionsDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.workflows.updateConditions(
      workflowId,
      stepId,
      body,
      request.authUser.id,
      readActorAssignmentId(request),
    );
  }

  @Post(':workflowId/drafts')
  copyActiveDraft(
    @Param('workflowId', workflowIdPipe) workflowId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.workflows.copyActiveDraft(
      workflowId,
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
