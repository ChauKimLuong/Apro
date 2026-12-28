import { describeDelegation } from './delegation-policy';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { streamAttachment } from '../common/files/request-attachment';
import {
  ApprovalInboxRepository,
  isPendingApproval,
  submittedDateRangeErrors,
  type ApprovalTaskDetailRecord,
} from './approval-inbox.repository';
import type { ApproveTaskDto } from './dto/approve-task.dto';
import type { RejectTaskDto } from './dto/reject-task.dto';
import type { RequestRevisionDto } from './dto/request-revision.dto';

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

function formatApprovalDetail(
  record: ApprovalTaskDetailRecord,
  canReject: boolean,
) {
  const { stepRun, delegation, delegationSnapshot, delegatedAt, ...task } =
    record;
  const { step, request, round, submission } = stepRun;
  const { attachments, ...submittedSnapshot } = submission;
  const { requester, currentRound } = request;
  const dateRangeErrors = submittedDateRangeErrors(record);
  return {
    task: {
      ...task,
      ...describeDelegation({ delegation, delegationSnapshot, delegatedAt }),
    },
    step: { ...step, status: stepRun.status },
    round,
    request: {
      id: request.id,
      status: request.status,
      templateVersion: request.templateVersion,
      decidedAt: request.decidedAt,
      ...submittedSnapshot,
      ...(attachments.length && {
        attachments: attachments.map(({ attachment }) => attachment),
      }),
      currentRound,
      requesterName: requester.user.fullName,
      requesterEmployeeCode: requester.user.employeeCode,
      requesterPositionName: requester.position.name,
      requesterUnitName: requester.organizationalUnit.name,
    },
    canApprove: isPendingApproval(record) && dateRangeErrors.length === 0,
    ...(dateRangeErrors.length > 0 && { dateRangeErrors }),
    canReject,
    canRequestRevision: canReject,
  };
}

@Injectable()
export class ApprovalInboxService {
  constructor(private readonly inbox: ApprovalInboxRepository) {}

  async list(userId: string, actorAssignmentId: string, handled = false) {
    const tasks = handled
      ? await this.inbox.list(userId, actorAssignmentId, true)
      : await this.inbox.list(userId, actorAssignmentId);
    if (!tasks) throw approvalInboxForbidden();

    return {
      data: tasks.map(
        ({
          id,
          requestId,
          dueAt,
          status,
          decidedAt,
          stepRun: { step, request },
          ...history
        }) => ({
          taskId: id,
          ...describeDelegation(history),
          requestId,
          templateName: request.templateRevision.name,
          requesterName: request.requester.user.fullName,
          requesterUnitName: request.requester.organizationalUnit.name,
          stepIndex: step.stepIndex,
          stepName: step.name,
          submittedAt: request.submittedAt,
          dueAt,
          ...(handled && { status, decidedAt }),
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
    return formatApprovalDetail(result.task, result.canReject);
  }

  async downloadAttachment(
    taskId: string,
    attachmentId: string,
    userId: string,
    actorAssignmentId: string,
  ) {
    const result = await this.inbox.findAttachment(
      taskId,
      attachmentId,
      userId,
      actorAssignmentId,
    );
    if (result.kind === 'forbidden') throw approvalInboxForbidden();
    if (result.kind === 'not_found') {
      throw new NotFoundException({
        statusCode: 404,
        code: 'REQUEST_ATTACHMENT_NOT_FOUND',
        message: 'Không tìm thấy tệp đính kèm trong nhiệm vụ duyệt này.',
      });
    }
    return streamAttachment(result.file);
  }

  async approve(
    taskId: string,
    input: ApproveTaskDto,
    userId: string,
    actorAssignmentId: string,
  ) {
    const result = await this.inbox.decideTask(
      taskId,
      'APPROVED',
      input.comment?.trim() || null,
      userId,
      actorAssignmentId,
      input.feedback?.trim() || null,
    );
    return this.formatDecision(result, 'Đã duyệt nhiệm vụ.');
  }

  async reject(
    taskId: string,
    input: RejectTaskDto,
    userId: string,
    actorAssignmentId: string,
  ) {
    const result = await this.inbox.decideTask(
      taskId,
      'REJECTED',
      input.reason,
      userId,
      actorAssignmentId,
    );
    return this.formatDecision(result, 'Đã ghi nhận từ chối nhiệm vụ.');
  }

  async requestRevision(
    taskId: string,
    input: RequestRevisionDto,
    userId: string,
    actorAssignmentId: string,
  ) {
    const result = await this.inbox.decideTask(
      taskId,
      'REVISION_REQUESTED',
      input.reason,
      userId,
      actorAssignmentId,
    );
    return this.formatDecision(result, 'Đã gửi yêu cầu bổ sung cho người nộp.');
  }

  private formatDecision(
    result: Awaited<ReturnType<ApprovalInboxRepository['decideTask']>>,
    message: string,
  ) {
    if (result.kind === 'forbidden') throw approvalInboxForbidden();
    if (result.kind === 'not_found') throw approvalTaskNotFound();
    if (result.kind === 'reject_forbidden') {
      if (result.decision === 'REVISION_REQUESTED') {
        throw new ForbiddenException({
          statusCode: 403,
          code: 'APPROVAL_TASK_REVISION_FORBIDDEN',
          message:
            'Phân công đang chọn không có quyền yêu cầu bổ sung cho đơn này.',
        });
      }
      throw new ForbiddenException({
        statusCode: 403,
        code: 'APPROVAL_TASK_REJECT_FORBIDDEN',
        message: 'Phân công đang chọn không có quyền từ chối nhiệm vụ này.',
      });
    }
    if (result.kind === 'invalid_date_range') {
      throw new ConflictException({
        statusCode: 409,
        code: 'REQUEST_DATE_RANGE_INVALID',
        message:
          'Đơn có khoảng ngày không hợp lệ. Vui lòng yêu cầu người nộp bổ sung.',
        errors: result.errors,
      });
    }
    if (result.kind === 'conflict') {
      throw new ConflictException({
        statusCode: 409,
        code: 'APPROVAL_TASK_ALREADY_HANDLED',
        message: 'Nhiệm vụ đã được xử lý. Vui lòng tải lại chi tiết.',
      });
    }
    return {
      message,
      ...formatApprovalDetail(result.task, false),
      currentStep: result.currentStep,
    };
  }
}
