import { ForbiddenException, Injectable } from '@nestjs/common';
import { ApprovalInboxRepository } from './approval-inbox.repository';

@Injectable()
export class ApprovalInboxService {
  constructor(private readonly inbox: ApprovalInboxRepository) {}

  async list(userId: string, actorAssignmentId: string) {
    const tasks = await this.inbox.list(userId, actorAssignmentId);
    if (!tasks) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'APPROVAL_INBOX_FORBIDDEN',
        message: 'Phân công đang chọn không có quyền duyệt đơn.',
      });
    }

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
}
