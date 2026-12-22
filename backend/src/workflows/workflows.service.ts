import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isTransactionWriteConflict } from '../database/transaction-write-conflict';
import type { SimulateWorkflowDto } from './dto/simulate-workflow.dto';
import { Prisma } from '../generated/prisma/client';
import type { CreateWorkflowStepDto } from './dto/create-workflow-step.dto';
import { readApproverRules, type ApproverRule } from './workflow-approvers';
import type { CreateWorkflowDto } from './dto/create-workflow.dto';
import type { UpdateWorkflowConditionsDto } from './dto/update-workflow-conditions.dto';
import type { UpdateWorkflowStepDto } from './dto/update-workflow-step.dto';
import {
  WorkflowsRepository,
  type StepOrderChange,
} from './workflows.repository';

type WorkflowReadResult<T> =
  { kind: 'found'; data: T } | { kind: 'not-found' } | { kind: 'forbidden' };

function readWorkflowResult<T>(
  result: WorkflowReadResult<T>,
  notFound: { code: string; message: string },
) {
  switch (result.kind) {
    case 'not-found':
      throw new NotFoundException({ statusCode: 404, ...notFound });
    case 'forbidden':
      throw new ForbiddenException({
        statusCode: 403,
        code: 'MISSING_PERMISSION',
        message: 'Bạn không có quyền xem quy trình của đơn vị áp dụng mẫu này.',
      });
    case 'found':
      return { data: result.data };
  }
}

function normalizeApproverRules(
  rules: CreateWorkflowStepDto['approverRules'],
): ApproverRule[] {
  const result = readApproverRules(rules);
  if (result.kind === 'valid') return result.rules;
  if (result.kind === 'duplicate') {
    throw new BadRequestException({
      statusCode: 400,
      code: 'DUPLICATE_WORKFLOW_APPROVER_RULE',
      message: 'Mỗi quy tắc người duyệt chỉ được chọn một lần trong bước.',
    });
  }
  throw new BadRequestException({
    statusCode: 400,
    code: 'INVALID_WORKFLOW_APPROVER_RULE',
    message: 'Vui lòng chọn lại cách xác định người duyệt.',
  });
}

function normalizeStepSla(sla: CreateWorkflowStepDto['sla']) {
  const slaMinutes = sla?.slaMinutes ?? null;
  const remindBeforeMinutes = sla?.remindBeforeMinutes ?? null;
  if (
    remindBeforeMinutes !== null &&
    (slaMinutes === null || remindBeforeMinutes >= slaMinutes)
  ) {
    throw new BadRequestException({
      statusCode: 400,
      code: 'INVALID_WORKFLOW_SLA',
      message: 'Số phút nhắc trước phải nhỏ hơn thời hạn duyệt.',
    });
  }

  return {
    slaMinutes,
    remindBeforeMinutes,
    escalationAssignmentId: sla?.escalationAssignmentId ?? null,
  };
}

function invalidEscalationAssignment() {
  return new BadRequestException({
    statusCode: 400,
    code: 'INVALID_WORKFLOW_ESCALATION_ASSIGNMENT',
    message: 'Vui lòng chọn phân công nhận cảnh báo quá hạn đang hiệu lực.',
  });
}

function throwWorkflowWriteError(error: unknown, conflictCode: string): never {
  if (
    isTransactionWriteConflict(error) ||
    (error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002')
  ) {
    throw new ConflictException({
      statusCode: 409,
      code: conflictCode,
      message: 'Dữ liệu vừa thay đổi. Vui lòng tải lại và thử lại.',
    });
  }
  throw error;
}

function workflowConfigurationForbidden() {
  return new ForbiddenException({
    statusCode: 403,
    code: 'MISSING_PERMISSION',
    message:
      'Bạn không có quyền cấu hình quy trình cho đơn vị áp dụng của mẫu này.',
  });
}

function workflowNotDraft(action: 'thêm' | 'sửa' | 'sắp xếp' | 'xóa') {
  return new ConflictException({
    statusCode: 409,
    code: 'WORKFLOW_NOT_DRAFT',
    message: `Chỉ có thể ${action} bước duyệt trong quy trình nháp.`,
  });
}

function invalidWorkflowApprover(
  kind: 'invalid-approver' | 'invalid-selector',
) {
  if (kind === 'invalid-selector') {
    return new BadRequestException({
      statusCode: 400,
      code: 'INVALID_WORKFLOW_APPROVER_REFERENCE',
      message:
        'Vui lòng chọn chức danh hoặc vai trò người duyệt đang hoạt động.',
    });
  }
  return new BadRequestException({
    statusCode: 400,
    code: 'INVALID_WORKFLOW_APPROVER_ASSIGNMENT',
    message: 'Vui lòng chọn phân công người duyệt đang hiệu lực.',
  });
}

@Injectable()
export class WorkflowsService {
  constructor(private readonly workflows: WorkflowsRepository) {}

  async listRoleOptions(userId: string, assignmentId: string) {
    const data = await this.workflows.listRoleOptions(userId, assignmentId);
    if (!data)
      throw new ForbiddenException('Bạn không có quyền cấu hình quy trình.');
    return { data };
  }

  async list(
    formTemplateId: string,
    userId: string,
    actorAssignmentId: string,
  ) {
    const result = await this.workflows.listByTemplate(
      formTemplateId,
      userId,
      actorAssignmentId,
    );
    if (result.kind === 'found') {
      return { data: result.data, template: result.template };
    }
    return readWorkflowResult(result, {
      code: 'FORM_TEMPLATE_NOT_FOUND',
      message: 'Không tìm thấy mẫu biểu đã chọn.',
    });
  }

  async getDetail(
    workflowId: string,
    userId: string,
    actorAssignmentId: string,
  ) {
    const result = await this.workflows.findDetail(
      workflowId,
      userId,
      actorAssignmentId,
    );
    return readWorkflowResult(result, {
      code: 'WORKFLOW_NOT_FOUND',
      message: 'Không tìm thấy quy trình đã chọn.',
    });
  }

  async simulate(
    id: string,
    body: SimulateWorkflowDto,
    userId: string,
    actor: string,
    preview = false,
  ) {
    return readWorkflowResult(
      await this.workflows.simulate(id, body, userId, actor, preview),
      {
        code: 'WORKFLOW_NOT_FOUND',
        message: 'Không tìm thấy quy trình hoặc người gửi đang làm việc.',
      },
    );
  }

  async addStep(
    workflowId: string,
    input: CreateWorkflowStepDto,
    userId: string,
    actorAssignmentId: string,
  ) {
    const result = await this.workflows
      .addStep(
        workflowId,
        {
          name: input.name.trim(),
          mode: input.mode,
          approverRules: normalizeApproverRules(input.approverRules),
          ...normalizeStepSla(input.sla),
        },
        userId,
        actorAssignmentId,
      )
      .catch((error: unknown) =>
        throwWorkflowWriteError(error, 'WORKFLOW_STEP_CONFLICT'),
      );

    switch (result.kind) {
      case 'not-found':
        throw new NotFoundException({
          statusCode: 404,
          code: 'WORKFLOW_NOT_FOUND',
          message: 'Không tìm thấy quy trình đã chọn.',
        });
      case 'forbidden':
        throw workflowConfigurationForbidden();
      case 'not-draft':
        throw workflowNotDraft('thêm');
      case 'invalid-approver':
      case 'invalid-selector':
        throw invalidWorkflowApprover(result.kind);
      case 'invalid-escalation':
        throw invalidEscalationAssignment();
      case 'created':
        return {
          code: 'WORKFLOW_STEP_CREATED',
          message: 'Đã thêm bước duyệt.',
          data: result.step,
        };
    }
  }

  async updateStep(
    workflowId: string,
    stepId: string,
    input: UpdateWorkflowStepDto,
    userId: string,
    actorAssignmentId: string,
  ) {
    const changes = {
      ...(input.name !== undefined && { name: input.name.trim() }),
      ...(input.mode !== undefined && { mode: input.mode }),
      ...(input.approverRules !== undefined && {
        approverRules: normalizeApproverRules(input.approverRules),
      }),
      ...(input.sla !== undefined && normalizeStepSla(input.sla)),
    };
    if (Object.keys(changes).length === 0) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'WORKFLOW_STEP_NO_CHANGES',
        message: 'Vui lòng gửi ít nhất một trường cần cập nhật.',
      });
    }

    const result = await this.workflows
      .updateStep(workflowId, stepId, changes, userId, actorAssignmentId)
      .catch((error: unknown) =>
        throwWorkflowWriteError(error, 'WORKFLOW_STEP_CONFLICT'),
      );

    switch (result.kind) {
      case 'not-found':
        throw new NotFoundException({
          statusCode: 404,
          code: 'WORKFLOW_STEP_NOT_FOUND',
          message: 'Không tìm thấy bước duyệt trong quy trình này.',
        });
      case 'forbidden':
        throw workflowConfigurationForbidden();
      case 'not-draft':
        throw workflowNotDraft('sửa');
      case 'invalid-approver':
      case 'invalid-selector':
        throw invalidWorkflowApprover(result.kind);
      case 'invalid-escalation':
        throw invalidEscalationAssignment();
      case 'updated':
        return {
          code: 'WORKFLOW_STEP_UPDATED',
          message: 'Đã cập nhật bước duyệt.',
          data: result.step,
        };
    }
  }

  async updateConditions(
    workflowId: string,
    stepId: string,
    input: UpdateWorkflowConditionsDto,
    userId: string,
    actorAssignmentId: string,
  ) {
    const result = await this.workflows
      .updateConditions(workflowId, stepId, input, userId, actorAssignmentId)
      .catch((error: unknown) =>
        throwWorkflowWriteError(error, 'WORKFLOW_STEP_CONFLICT'),
      );
    switch (result.kind) {
      case 'not-found':
        throw new NotFoundException({
          statusCode: 404,
          code: 'WORKFLOW_STEP_NOT_FOUND',
          message: 'Không tìm thấy bước duyệt trong quy trình này.',
        });
      case 'forbidden':
        throw workflowConfigurationForbidden();
      case 'not-draft':
        throw workflowNotDraft('sửa');
      case 'conditional-first':
        throw new BadRequestException({
          statusCode: 400,
          code: 'WORKFLOW_FIRST_STEP_CONDITIONAL',
          message: 'Bước đầu tiên phải luôn chạy.',
        });
      case 'invalid':
        throw new BadRequestException({
          statusCode: 400,
          code: 'INVALID_WORKFLOW_CONDITION',
          message: `Điều kiện ${result.index + 1} không phù hợp với trường hoặc kiểu dữ liệu của phiên bản mẫu đã gắn.`,
        });
      case 'updated':
        return {
          code: 'WORKFLOW_CONDITIONS_UPDATED',
          message: 'Đã lưu điều kiện chạy bước.',
          data: result.step,
        };
    }
  }

  async changeStepOrder(
    workflowId: string,
    input: StepOrderChange,
    userId: string,
    actorAssignmentId: string,
  ) {
    const deleting = 'deleteId' in input;
    const result = await this.workflows
      .changeStepOrder(workflowId, input, userId, actorAssignmentId)
      .catch((error: unknown) =>
        throwWorkflowWriteError(error, 'WORKFLOW_STEP_CONFLICT'),
      );

    switch (result.kind) {
      case 'not-found':
        throw new NotFoundException({
          statusCode: 404,
          code: 'WORKFLOW_NOT_FOUND',
          message: 'Không tìm thấy quy trình đã chọn.',
        });
      case 'step-not-found':
        throw new NotFoundException({
          statusCode: 404,
          code: 'WORKFLOW_STEP_NOT_FOUND',
          message: 'Không tìm thấy bước duyệt trong quy trình này.',
        });
      case 'forbidden':
        throw workflowConfigurationForbidden();
      case 'not-draft':
        throw workflowNotDraft(deleting ? 'xóa' : 'sắp xếp');
      case 'order-changed':
        throw new ConflictException({
          statusCode: 409,
          code: 'WORKFLOW_STEP_ORDER_CHANGED',
          message: 'Danh sách bước vừa thay đổi. Vui lòng tải lại quy trình.',
        });
      case 'conditional-first':
        throw new ConflictException({
          statusCode: 409,
          code: 'WORKFLOW_FIRST_STEP_CONDITIONAL',
          message: 'Bước đầu tiên phải luôn chạy. Vui lòng chọn thứ tự khác.',
        });
      case 'changed':
        return {
          code: deleting ? 'WORKFLOW_STEP_DELETED' : 'WORKFLOW_STEPS_REORDERED',
          message: deleting
            ? 'Đã xóa bước duyệt.'
            : 'Đã đổi thứ tự bước duyệt.',
          data: result.steps,
        };
    }
  }

  async activate(
    workflowId: string,
    userId: string,
    actorAssignmentId: string,
  ) {
    const result = await this.workflows
      .activate(workflowId, userId, actorAssignmentId)
      .catch((error: unknown) =>
        throwWorkflowWriteError(error, 'WORKFLOW_ACTIVATION_CONFLICT'),
      );

    switch (result.kind) {
      case 'not-found':
        throw new NotFoundException({
          statusCode: 404,
          code: 'WORKFLOW_NOT_FOUND',
          message: 'Không tìm thấy quy trình đã chọn.',
        });
      case 'forbidden':
        throw new ForbiddenException({
          statusCode: 403,
          code: 'MISSING_PERMISSION',
          message:
            'Bạn không có quyền kích hoạt quy trình trong đơn vị áp dụng mẫu này.',
        });
      case 'template-changed':
        throw new ConflictException({
          statusCode: 409,
          code: 'WORKFLOW_TEMPLATE_VERSION_CHANGED',
          message:
            'Chỉ có thể kích hoạt quy trình gắn với phiên bản mẫu đang sử dụng trong đơn vị còn hoạt động.',
        });
      case 'empty':
        throw new ConflictException({
          statusCode: 409,
          code: 'WORKFLOW_EMPTY',
          message: 'Vui lòng thêm ít nhất một bước duyệt trước khi kích hoạt.',
        });
      case 'conditional-first':
        throw new ConflictException({
          statusCode: 409,
          code: 'WORKFLOW_FIRST_STEP_CONDITIONAL',
          message:
            'Vui lòng bỏ điều kiện ở bước đầu tiên trước khi kích hoạt quy trình.',
        });
      case 'invalid-step':
      case 'invalid-approvers':
        throw new ConflictException({
          statusCode: 409,
          code: 'WORKFLOW_STEP_INVALID',
          message:
            result.kind === 'invalid-approvers'
              ? `Vui lòng kiểm tra lại người duyệt của bước ${result.stepIndex}.`
              : `Cấu hình bước ${result.stepIndex} không hợp lệ. Vui lòng kiểm tra thứ tự và điều kiện.`,
        });
      case 'active':
        return {
          code: 'WORKFLOW_ACTIVATED',
          message: 'Đã kích hoạt quy trình.',
          data: result.data,
        };
    }
  }

  async copyActiveDraft(
    workflowId: string,
    userId: string,
    actorAssignmentId: string,
  ) {
    const result = await this.workflows
      .copyActiveDraft(workflowId, userId, actorAssignmentId)
      .catch((error: unknown) =>
        throwWorkflowWriteError(error, 'WORKFLOW_VERSION_CONFLICT'),
      );

    switch (result.kind) {
      case 'not-found':
        throw new NotFoundException({
          statusCode: 404,
          code: 'WORKFLOW_NOT_FOUND',
          message: 'Không tìm thấy quy trình đã chọn.',
        });
      case 'forbidden':
        throw workflowConfigurationForbidden();
      case 'not-active':
        throw new ConflictException({
          statusCode: 409,
          code: 'WORKFLOW_SOURCE_NOT_ACTIVE',
          message:
            'Vui lòng chọn quy trình đang sử dụng để tạo bản nháp chỉnh sửa.',
        });
      case 'template-changed':
        throw new ConflictException({
          statusCode: 409,
          code: 'WORKFLOW_TEMPLATE_VERSION_CHANGED',
          message:
            'Phiên bản hoặc trạng thái mẫu đã thay đổi. Vui lòng tạo quy trình từ mẫu đang sử dụng.',
        });
      case 'empty-source':
        throw new ConflictException({
          statusCode: 409,
          code: 'WORKFLOW_EMPTY',
          message: 'Quy trình đang chọn chưa có bước duyệt để sao chép.',
        });
      case 'created':
        return {
          code: 'WORKFLOW_EDIT_DRAFT_CREATED',
          message: 'Đã tạo bản nháp chỉnh sửa từ quy trình đang sử dụng.',
          data: result.workflow,
        };
    }
  }

  async createDraft(
    input: CreateWorkflowDto,
    userId: string,
    actorAssignmentId: string,
  ) {
    const result = await this.workflows
      .createDraft(input, userId, actorAssignmentId)
      .catch((error: unknown) =>
        throwWorkflowWriteError(error, 'WORKFLOW_VERSION_CONFLICT'),
      );

    switch (result.kind) {
      case 'not-found':
        throw new NotFoundException({
          statusCode: 404,
          code: 'FORM_TEMPLATE_NOT_FOUND',
          message: 'Không tìm thấy mẫu biểu đã chọn.',
        });
      case 'forbidden':
        throw workflowConfigurationForbidden();
      case 'template-changed':
        throw new ConflictException({
          statusCode: 409,
          code: 'WORKFLOW_TEMPLATE_VERSION_CHANGED',
          message:
            'Mẫu hoặc phiên bản đang dùng đã thay đổi. Vui lòng tải lại và chọn mẫu.',
        });
      case 'created':
        return {
          code: 'WORKFLOW_DRAFT_CREATED',
          message: 'Đã tạo bản nháp quy trình.',
          data: result.workflow,
        };
    }
  }
}
