import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ApprovalInboxRepository,
  isPendingApproval,
  type ApprovalTaskDetailRecord,
} from './approval-inbox.repository';
import type { ApproveTaskDto } from './dto/approve-task.dto';

function approvalInboxForbidden() {
  return new ForbiddenException({
    statusCode: 403,
    code: 'APPROVAL_INBOX_FORBIDDEN',
    message: 'Phân công đang chọn không có quyền duyệt đơn.',
  });
}

function approvalTaskNotFound() {
  return new NotFoundException({
    statusCode: 404,
    code: 'APPROVAL_TASK_NOT_FOUND',
    message: 'Không tìm thấy nhiệm vụ duyệt. Vui lòng kiểm tra lại phân công.',
  });
}

function formatApprovalDetail(record: ApprovalTaskDetailRecord) {
  const { stepRun, ...task } = record;
  const { step, request } = stepRun;
  const { requester, ...requestData } = request;
  return {
    task,
    step: { ...step, status: stepRun.status },
    request: {
      ...requestData,
      requesterName: requester.user.fullName,
      requesterUnitName: requester.organizationalUnit.name,
    },
    canApprove: isPendingApproval(record),
  };
}

@Injectable()
export class ApprovalInboxService {
  constructor(private readonly inbox: ApprovalInboxRepository) {}

  async list(userId: string, actorAssignmentId: string) {
    const tasks = await this.inbox.list(userId, actorAssignmentId);
    if (!tasks) throw approvalInboxForbidden();

    return {
      data: tasks.map(
        ({ id, requestId, dueAt, stepRun: { step, request } }) => ({
          taskId: id,
          requestId,
          templateName: request.templateRevision.name,
          requesterName: request.requester.user.fullName,
          requesterUnitName: request.requester.organizationalUnit.name,
          stepIndex: step.stepIndex,
          stepName: step.name,
          submittedAt: request.submittedAt,
          dueAt,
        }),
      ),
    };
  }

  async getDetail(taskId: string, userId: string, actorAssignmentId: string) {
    const result = await this.inbox.getDetail(
      taskId,
      userId,
      actorAssignmentId,
    );
    if (result.kind === 'forbidden') throw approvalInboxForbidden();
    if (result.kind === 'not_found') throw approvalTaskNotFound();
    return formatApprovalDetail(result.task);
  }

  async approve(
    taskId: string,
    input: ApproveTaskDto,
    userId: string,
    actorAssignmentId: string,
  ) {
    const result = await this.inbox.approve(
      taskId,
      input.comment?.trim() || null,
      userId,
      actorAssignmentId,
    );
    if (result.kind === 'forbidden') throw approvalInboxForbidden();
    if (result.kind === 'not_found') throw approvalTaskNotFound();
    if (result.kind === 'conflict') {
      throw new ConflictException({
        statusCode: 409,
        code: 'APPROVAL_TASK_ALREADY_HANDLED',
        message: 'Nhiệm vụ đã được xử lý. Vui lòng tải lại chi tiết.',
      });
    }
    return {
      message: 'Đã duyệt nhiệm vụ.',
      ...formatApprovalDetail(result.task),
      currentStep: result.currentStep,
    };
  }
}
