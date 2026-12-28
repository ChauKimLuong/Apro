import { describeDelegation } from '../workflow-execution/delegation-policy';
import type { ListAuditDto } from './dto/list-audit.dto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PreparedAttachment } from '../common/files/request-attachment';
import { isTransactionWriteConflict } from '../database/transaction-write-conflict';
import { Prisma } from '../generated/prisma/client';
import { formatApprovalAssignee } from '../workflow-execution/approval-assignee';
import type { CancelRequestDto } from './dto/cancel-request.dto';
import type { CreateRequestDraftDto } from './dto/create-request-draft.dto';
import type { SubmitNewRequestDto } from './dto/submit-new-request.dto';
import type { SubmitRequestDraftDto } from './dto/submit-request-draft.dto';
import type { UpdateRequestDraftDto } from './dto/update-request-draft.dto';
import { RequestsRepository } from './requests.repository';

type SubmissionResult = Awaited<
  ReturnType<
    RequestsRepository['submitDraft'] | RequestsRepository['submitNewRequest']
  >
>;

function invalidDraftValues(errors: Array<{ field: string; message: string }>) {
  return new BadRequestException({
    statusCode: 400,
    code: 'REQUEST_DRAFT_VALUES_INVALID',
    message: 'Vui lòng kiểm tra lại dữ liệu đã nhập.',
    errors,
  });
}

function submissionConflict() {
  return new ConflictException({
    statusCode: 409,
    code: 'REQUEST_SUBMISSION_CONFLICT',
    message:
      'Yêu cầu gửi đơn này đã được xử lý. Vui lòng kiểm tra mục Đơn đã gửi.',
  });
}

function draftChanged() {
  return new ConflictException({
    statusCode: 409,
    code: 'REQUEST_DRAFT_CHANGED',
    message: 'Đơn nháp đã thay đổi. Vui lòng mở lại đơn để tiếp tục.',
  });
}

function draftAssignmentForbidden() {
  return new ForbiddenException({
    statusCode: 403,
    code: 'REQUEST_DRAFT_ASSIGNMENT_UNAVAILABLE',
    message: 'Vui lòng chọn lại phân công đang thao tác.',
  });
}

function submittedAssignmentUnavailable() {
  return new ForbiddenException({
    statusCode: 403,
    code: 'REQUEST_ASSIGNMENT_UNAVAILABLE',
    message: 'Vui lòng chọn lại phân công đang thao tác.',
  });
}

function submittedRequestNotFound() {
  return new NotFoundException({
    statusCode: 404,
    code: 'SUBMITTED_REQUEST_NOT_FOUND',
    message: 'Không tìm thấy đơn đã gửi. Vui lòng kiểm tra lại danh sách.',
  });
}

@Injectable()
export class RequestsService {
  constructor(private readonly requests: RequestsRepository) {}

  async listDrafts(
    userId: string,
    actorAssignmentId: string,
    includeCancelled = false,
  ) {
    const result = await this.requests.listDrafts(
      userId,
      actorAssignmentId,
      includeCancelled,
    );
    if (result.kind === 'forbidden') throw draftAssignmentForbidden();

    return {
      data: result.drafts.map(({ templateRevision, ...draft }) => ({
        ...draft,
        templateName: templateRevision.name,
      })),
    };
  }

  getDraft(id: string, userId: string, actorAssignmentId: string) {
    return this.getDetail(id, userId, actorAssignmentId, true);
  }

  async getDetail(
    id: string,
    userId: string,
    actorAssignmentId: string,
    draftOnly = false,
  ) {
    const result = await this.requests.findDraft(
      id,
      userId,
      actorAssignmentId,
      !draftOnly,
    );
    if (result.kind === 'forbidden') throw draftAssignmentForbidden();
    if (result.kind === 'not_found') {
      if (!draftOnly) return this.getSubmitted(id, userId, actorAssignmentId);
      throw new NotFoundException({
        statusCode: 404,
        code: 'REQUEST_DRAFT_NOT_FOUND',
        message: 'Không tìm thấy đơn nháp. Vui lòng kiểm tra lại danh sách.',
      });
    }
    return {
      request: result.draft,
      canEdit: result.canEdit,
      canSubmit: result.canSubmit,
      canCancel: result.canCancel,
      revisionReason: result.revisionReason,
      dateRanges: result.dateRanges,
    };
  }

  async listSubmitted(userId: string, actorAssignmentId: string) {
    const result = await this.requests.listSubmitted(userId, actorAssignmentId);
    if (result.kind === 'forbidden') throw submittedAssignmentUnavailable();

    return {
      data: result.items.map(
        ({ templateRevision, stepRuns, formData, ...item }) => ({
          ...item,
          ...ownDateSummary(formData),
          ...(stepRuns[0] && { currentStep: stepRuns[0].step.name }),
          approvers: stepRuns.flatMap((run) =>
            run.tasks.map((task) => task.assignee.user.fullName),
          ),
          templateName: templateRevision.name,
        }),
      ),
    };
  }

  async getSubmitted(id: string, userId: string, actorAssignmentId: string) {
    const result = await this.requests.findSubmitted(
      id,
      userId,
      actorAssignmentId,
    );
    if (result.kind === 'forbidden') throw submittedAssignmentUnavailable();

    if (result.kind === 'not_found') throw submittedRequestNotFound();

    return {
      request: result.request,
      canCancel: result.canCancel,
      stepRun: result.stepRun,
      canRevise: result.canRevise,
      revisionReason: result.revisionReason,
      ...(result.dateRangeErrors.length > 0 && {
        dateRangeErrors: result.dateRangeErrors,
      }),
    };
  }

  async getSubmission(
    id: string,
    round: number,
    userId: string,
    actorAssignmentId: string,
  ) {
    const result = await this.requests.findSubmission(
      id,
      round,
      userId,
      actorAssignmentId,
    );
    if (result.kind === 'forbidden') throw submittedAssignmentUnavailable();
    if (result.kind === 'not_found') throw submittedRequestNotFound();
    return result.submission;
  }

  async getProgress(id: string, userId: string, actorAssignmentId: string) {
    const result = await this.requests.findProgress(
      id,
      userId,
      actorAssignmentId,
    );
    if (result.kind === 'forbidden') throw submittedAssignmentUnavailable();
    if (result.kind === 'not_found') throw submittedRequestNotFound();

    const {
      status,
      submittedAt,
      decidedAt,
      workflow,
      stepRuns,
      submissions,
      currentRound,
    } = result.request;
    const runsByRound = new Map<
      number,
      Map<string, (typeof stepRuns)[number]>
    >();
    for (const run of stepRuns) {
      let round = runsByRound.get(run.round);
      if (!round) {
        round = new Map();
        runsByRound.set(run.round, round);
      }
      round.set(run.workflowStepId, run);
    }
    const rounds = submissions.map((submission) => {
      const runs = runsByRound.get(submission.round);
      const configuredSteps = runs ? (workflow?.steps ?? []) : [];
      const unreachedStatus =
        submission.round === currentRound && status === 'PENDING'
          ? 'NOT_STARTED'
          : 'NOT_REACHED';
      return {
        ...submission,
        steps: configuredSteps.map(({ id: stepId, ...step }) => {
          const run = runs?.get(stepId);
          return {
            ...step,
            status: run?.status ?? unreachedStatus,
            conditionMatched: run?.conditionMatched ?? null,
            blockedReason: run?.blockedReason ?? null,
            enteredAt: run?.enteredAt ?? null,
            completedAt: run?.completedAt ?? null,
            tasks: (run?.tasks ?? []).map((task) => ({
              ...formatApprovalAssignee(task.assignee),
              ...describeDelegation(task),
              ...(task.feedback && { feedback: task.feedback }),
              status: task.status,
              decidedAt: task.decidedAt,
              rejectionReason:
                task.status === 'REJECTED' ? task.decisionComment : null,
              ...(task.status === 'REVISION_REQUESTED'
                ? { revisionReason: task.decisionComment }
                : {}),
            })),
          };
        }),
      };
    });
    const steps =
      rounds.find(({ round }) => round === currentRound)?.steps ?? [];
    const hasExecution = stepRuns.length > 0;
    const currentStep = steps.find(
      (step) => step.status === 'RUNNING' || step.status === 'BLOCKED',
    );

    return {
      requestId: result.request.id,
      status,
      submittedAt,
      decidedAt,
      workflowVersion: workflow?.version ?? null,
      hasExecution,
      currentRound,
      rounds,
      currentStepIndex:
        status === 'PENDING' ? (currentStep?.stepIndex ?? null) : null,
      steps,
    };
  }

  async listAudit(query: ListAuditDto, userId: string, assignmentId: string) {
    const result = await this.requests.listAudit(query, userId, assignmentId);
    if (!result)
      throw new ForbiddenException(
        'Phân công đang chọn không có quyền xem nhật ký.',
      );
    const { logs, ...pagination } = result;
    return {
      ...pagination,
      items: logs.map(({ actor, request, workflow, formTemplate, ...log }) => ({
        ...log,
        actorName: actor.user.fullName,
        canOpenRequest: request?.requesterAssignmentId === assignmentId,
        templateName:
          request?.templateRevision.name ??
          workflow?.templateRevision.name ??
          formTemplate?.currentRevision.name ??
          null,
      })),
    };
  }

  async getAuditLogs(id: string, userId: string, actorAssignmentId: string) {
    const result = await this.requests.findAuditLogs(
      id,
      userId,
      actorAssignmentId,
    );
    if (result.kind === 'forbidden') {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'REQUEST_AUDIT_VIEW_FORBIDDEN',
        message: 'Phân công đang chọn không có quyền xem nhật ký đơn.',
      });
    }
    if (result.kind === 'not_found') throw submittedRequestNotFound();

    return {
      request: result.request,
      data: result.logs.map(({ actor, details, ...log }) => ({
        ...(details ? { details } : {}),
        ...log,
        actorName: actor.user.fullName,
      })),
    };
  }

  async createDraft(
    input: CreateRequestDraftDto,
    userId: string,
    actorAssignmentId: string,
    files: PreparedAttachment[] = [],
  ) {
    const result = await this.requests
      .createDraft(input, userId, actorAssignmentId, files)
      .catch((error: unknown) => {
        if (isTransactionWriteConflict(error)) {
          throw new ConflictException({
            statusCode: 409,
            code: 'REQUEST_CREATE_CONFLICT',
            message: 'Có thay đổi đồng thời. Vui lòng thử tạo đơn lại.',
          });
        }
        throw error;
      });

    switch (result.kind) {
      case 'forbidden':
        throw new ForbiddenException({
          statusCode: 403,
          code: 'REQUEST_CREATE_FORBIDDEN',
          message: 'Phân công đang chọn không có quyền tạo đơn.',
        });
      case 'template_not_found':
        throw new NotFoundException({
          statusCode: 404,
          code: 'ACTIVE_TEMPLATE_NOT_FOUND',
          message: 'Mẫu này không còn khả dụng. Vui lòng chọn lại mẫu.',
        });
      case 'version_changed':
        throw new ConflictException({
          statusCode: 409,
          code: 'TEMPLATE_VERSION_CHANGED',
          message: 'Mẫu đã có phiên bản mới. Vui lòng tải lại mẫu để tạo đơn.',
        });
      case 'invalid_values':
        throw invalidDraftValues(result.errors);
      case 'created':
        return {
          message: 'Đã tạo đơn nháp.',
          request: result.draft,
          canSubmit: result.canSubmit,
          canCancel: result.canCancel,
        };
    }
  }

  async saveDraft(
    id: string,
    input: UpdateRequestDraftDto,
    userId: string,
    actorAssignmentId: string,
  ) {
    const result = await this.requests
      .saveDraft(id, input, userId, actorAssignmentId)
      .catch((error: unknown) => {
        if (isTransactionWriteConflict(error)) throw draftChanged();
        throw error;
      });

    switch (result.kind) {
      case 'forbidden':
        throw new ForbiddenException({
          statusCode: 403,
          code: 'REQUEST_CREATE_FORBIDDEN',
          message: 'Phân công đang chọn không có quyền lập đơn.',
        });
      case 'not_found':
        throw new NotFoundException({
          statusCode: 404,
          code: 'REQUEST_NOT_FOUND',
          message: 'Không tìm thấy đơn. Vui lòng kiểm tra lại phân công.',
        });
      case 'not_editable':
        throw new ConflictException({
          statusCode: 409,
          code: 'REQUEST_DRAFT_NOT_EDITABLE',
          message: 'Đơn hiện không ở trạng thái có thể chỉnh sửa.',
        });
      case 'stale':
        throw draftChanged();
      case 'invalid_values':
        throw invalidDraftValues(result.errors);
      case 'saved':
        return {
          message:
            result.request.status === 'NEEDS_REVISION'
              ? 'Đã lưu nội dung bổ sung.'
              : 'Đã lưu đơn nháp.',
          request: result.request,
        };
    }
  }

  async submitDraft(
    id: string,
    input: SubmitRequestDraftDto,
    userId: string,
    actorAssignmentId: string,
  ) {
    const result = await this.requests
      .submitDraft(id, input, userId, actorAssignmentId)
      .catch((error: unknown) => {
        if (isTransactionWriteConflict(error)) throw draftChanged();
        throw error;
      });
    return this.submissionResponse(result);
  }

  async retryApproval(id: string, userId: string, actorAssignmentId: string) {
    const result = await this.requests.retryApproval(
      id,
      userId,
      actorAssignmentId,
    );
    switch (result.kind) {
      case 'forbidden':
        throw new ForbiddenException('Bạn không có quyền gửi đơn.');
      case 'not_found':
        throw new NotFoundException('Không tìm thấy đơn của bạn.');
      case 'conflict':
        throw new ConflictException(
          'Đơn không còn ở trạng thái có thể chạy lại.',
        );
      case 'retried':
        return { stepRun: result.stepRun };
    }
  }

  async cancelRequest(
    id: string,
    expectedStatus: CancelRequestDto['expectedStatus'],
    userId: string,
    actorAssignmentId: string,
  ) {
    const result = await this.requests.cancelRequest(
      id,
      expectedStatus,
      userId,
      actorAssignmentId,
    );

    switch (result.kind) {
      case 'forbidden':
        throw new ForbiddenException({
          statusCode: 403,
          code: 'REQUEST_CANCEL_FORBIDDEN',
          message: 'Phân công đang chọn không có quyền hủy đơn.',
        });
      case 'not_found':
        throw new NotFoundException({
          statusCode: 404,
          code: 'REQUEST_NOT_FOUND',
          message: 'Không tìm thấy đơn. Vui lòng kiểm tra lại phân công.',
        });
      case 'conflict':
        throw new ConflictException({
          statusCode: 409,
          code: 'REQUEST_CANCEL_CONFLICT',
          message:
            'Trạng thái đơn đã thay đổi. Vui lòng mở lại đơn để kiểm tra.',
        });
      case 'cancelled':
        return { message: 'Đã hủy đơn.', request: result.request };
    }
  }

  async submitNewRequest(
    input: SubmitNewRequestDto,
    userId: string,
    actorAssignmentId: string,
    files: PreparedAttachment[] = [],
  ) {
    const result = await this.requests
      .submitNewRequest(input, userId, actorAssignmentId, files)
      .catch((error: unknown) => {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          throw submissionConflict();
        }
        if (isTransactionWriteConflict(error)) {
          throw new ConflictException({
            statusCode: 409,
            code: 'REQUEST_CREATE_CONFLICT',
            message: 'Có thay đổi đồng thời. Vui lòng thử gửi đơn lại.',
          });
        }
        throw error;
      });
    return this.submissionResponse(result);
  }

  private submissionResponse(result: SubmissionResult) {
    switch (result.kind) {
      case 'forbidden':
        throw new ForbiddenException({
          statusCode: 403,
          code: 'REQUEST_SUBMIT_FORBIDDEN',
          message: 'Phân công đang chọn không có quyền gửi đơn.',
        });
      case 'outside_template_scope':
        throw new ForbiddenException({
          statusCode: 403,
          code: 'REQUEST_TEMPLATE_OUT_OF_SCOPE',
          message: 'Mẫu này không còn áp dụng cho phân công đang chọn.',
        });
      case 'not_found':
        throw new NotFoundException({
          statusCode: 404,
          code: 'REQUEST_NOT_FOUND',
          message: 'Không tìm thấy đơn. Vui lòng kiểm tra lại phân công.',
        });
      case 'not_editable':
        throw new ConflictException({
          statusCode: 409,
          code: 'REQUEST_DRAFT_NOT_EDITABLE',
          message: 'Đơn hiện không ở trạng thái có thể gửi. Vui lòng tải lại.',
        });
      case 'stale':
        throw draftChanged();
      case 'submission_conflict':
        throw submissionConflict();
      case 'invalid_values':
        throw new BadRequestException({
          statusCode: 400,
          code: 'REQUEST_SUBMIT_VALUES_INVALID',
          message:
            'Vui lòng kiểm tra các trường được đánh dấu trước khi gửi đơn.',
          errors: result.errors,
        });
      case 'template_unavailable':
        throw new ConflictException({
          statusCode: 409,
          code: 'REQUEST_TEMPLATE_UNAVAILABLE',
          message: 'Mẫu của đơn hiện không còn được sử dụng.',
        });
      case 'template_changed':
        throw new ConflictException({
          statusCode: 409,
          code: 'REQUEST_TEMPLATE_VERSION_CHANGED',
          message:
            'Mẫu đã có phiên bản mới. Vui lòng tạo đơn từ mẫu đang sử dụng.',
        });
      case 'workflow_unavailable':
        throw new ConflictException({
          statusCode: 409,
          code: 'REQUEST_WORKFLOW_UNAVAILABLE',
          message:
            'Mẫu này chưa có quy trình duyệt đang sử dụng. Vui lòng thử lại sau.',
        });
      case 'submitted':
        return {
          message:
            result.request.currentRound > 1
              ? 'Đã gửi lại đơn để duyệt.'
              : 'Đã gửi đơn.',
          request: result.request,
          stepRun: result.stepRun,
        };
    }
  }
}

function ownDateSummary(raw: unknown) {
  const data = raw as {
    template?: { fields?: { key: string; type: string; label: string }[] };
    values?: Record<string, unknown>;
  } | null;
  if (!Array.isArray(data?.template?.fields)) return {};
  const dates = data.template.fields
    .flatMap((field) => {
      const value = data.values?.[field.key];
      return field.type === 'DATE' &&
        typeof value === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? [field.label + ' ' + value.split('-').reverse().join('/')]
        : [];
    })
    .slice(0, 2);
  return dates.length ? { dateSummary: dates.join(' · ') } : {};
}
