import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ApprovalInboxRepository } from './approval-inbox.repository';

function approvalInboxForbidden() {
  return new ForbiddenException({
    statusCode: 403,
    code: 'APPROVAL_INBOX_FORBIDDEN',
    message: 'Phân công đang chọn không có quyền duyệt đơn.',
  });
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
    if (result.kind === 'not_found') {
      throw new NotFoundException({
        statusCode: 404,
        code: 'APPROVAL_TASK_NOT_FOUND',
        message:
          'Không tìm thấy nhiệm vụ duyệt. Vui lòng kiểm tra lại phân công.',
      });
    }

    const { stepRun, ...task } = result.task;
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
      canApprove:
        task.status === 'PENDING' &&
        stepRun.status === 'RUNNING' &&
        request.status === 'PENDING',
    };
  }
}
