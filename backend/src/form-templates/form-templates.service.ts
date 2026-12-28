import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  formDateRanges,
  readLeaveDaysConfig,
} from '../common/forms/leave-days';
import { isTransactionWriteConflict } from '../database/transaction-write-conflict';
import { Prisma } from '../generated/prisma/client';
import type { CreateFormTemplateDto } from './dto/create-form-template.dto';
import type { SaveFormTemplateWorkingDraftDto } from './dto/form-template-working-draft.dto';
import type { ReviewFormTemplateDto } from './dto/review-form-template.dto';
import type { UpdateFormTemplateDraftDto } from './dto/update-form-template-draft.dto';
import { assertValidFields } from './form-field-validation';
import { FormTemplatesRepository } from './form-templates.repository';

function draftNotFound() {
  return new NotFoundException({
    statusCode: 404,
    code: 'FORM_TEMPLATE_DRAFT_NOT_FOUND',
    message: 'Không tìm thấy mẫu nháp trong phân công đang chọn.',
  });
}

function invalidTargetUnit() {
  return new BadRequestException({
    statusCode: 400,
    code: 'INVALID_FORM_TEMPLATE_TARGET_UNIT',
    message:
      'Vui lòng chọn đơn vị của phân công hiện tại hoặc một đơn vị cấp trên.',
  });
}

function targetUnitChanged() {
  return new ConflictException({
    statusCode: 409,
    code: 'FORM_TEMPLATE_TARGET_CHANGED',
    message:
      'Dữ liệu vừa thay đổi. Vui lòng tải lại đơn vị áp dụng và thử lại.',
  });
}

function reviewForbidden() {
  return new ForbiddenException({
    statusCode: 403,
    code: 'MISSING_PERMISSION',
    message: 'Phân công đang chọn không có quyền kiểm duyệt mẫu.',
  });
}

function activeTemplateAssignmentForbidden() {
  return new ForbiddenException({
    statusCode: 403,
    code: 'FORM_TEMPLATE_ASSIGNMENT_FORBIDDEN',
    message: 'Vui lòng chọn một phân công đang hiệu lực của bạn.',
  });
}

function managedTemplateForbidden() {
  return new ForbiddenException({
    statusCode: 403,
    code: 'MISSING_PERMISSION',
    message: 'Phân công đang chọn không có quyền quản lý mẫu biểu.',
  });
}

function managedTemplateNotFound() {
  return new NotFoundException({
    statusCode: 404,
    code: 'FORM_TEMPLATE_MANAGED_NOT_FOUND',
    message: 'Không tìm thấy mẫu biểu trong phạm vi quản lý của bạn.',
  });
}

function workingDraftConflict(code: string, message: string) {
  return new ConflictException({ statusCode: 409, code, message });
}

type WorkingDraftOperation = ReturnType<
  FormTemplatesRepository[
    | 'startWorkingDraft'
    | 'getWorkingDraft'
    | 'saveWorkingDraft'
    | 'submitWorkingDraft']
>;

type DeleteDraftOperation = ReturnType<
  FormTemplatesRepository['deleteInitialDraft' | 'deleteWorkingDraft']
>;

async function draftDeletionResponse(operation: DeleteDraftOperation) {
  const changed = () =>
    new ConflictException({
      statusCode: 409,
      code: 'FORM_TEMPLATE_DRAFT_DELETE_CONFLICT',
      message:
        'Không thể xóa bản nháp ở phiên bản hoặc trạng thái hiện tại. Vui lòng tải lại.',
    });
  const result = await operation.catch((error: unknown) => {
    if (isTransactionWriteConflict(error)) throw changed();
    throw error;
  });

  switch (result.kind) {
    case 'not-found':
      throw draftNotFound();
    case 'forbidden':
      throw new ForbiddenException({
        statusCode: 403,
        code: 'MISSING_PERMISSION',
        message: 'Phân công đang chọn không có quyền xóa bản nháp này.',
      });
    case 'changed':
      throw changed();
    case 'deleted':
      return {
        code: 'FORM_TEMPLATE_DRAFT_DELETED',
        message: 'Đã xóa bản nháp.',
      };
  }
}

type PublishOperation = ReturnType<
  FormTemplatesRepository['publishInitialDraft' | 'publishWorkingDraft']
>;

async function publicationResponse(operation: PublishOperation) {
  const changed = () =>
    new ConflictException({
      statusCode: 409,
      code: 'FORM_TEMPLATE_PUBLICATION_CONFLICT',
      message:
        'Phiên bản hoặc trạng thái mẫu vừa thay đổi. Vui lòng tải lại trước khi xuất bản.',
    });
  const result = await operation.catch((error: unknown) => {
    if (isTransactionWriteConflict(error)) throw changed();
    throw error;
  });
  switch (result.kind) {
    case 'forbidden':
      throw new ForbiddenException({
        statusCode: 403,
        code: 'MISSING_PERMISSION',
        message: 'Phân công đang chọn không có quyền xuất bản mẫu này.',
      });
    case 'not-found':
      throw draftNotFound();
    case 'changed':
      throw changed();
    case 'not-ready':
      throw new BadRequestException({
        statusCode: 400,
        code: 'FORM_TEMPLATE_PUBLICATION_NOT_READY',
        message: 'Lưu bản nháp có ít nhất một trường trước khi xuất bản.',
      });
    case 'published':
      return {
        code: 'FORM_TEMPLATE_PUBLISHED',
        message: `Đã xuất bản phiên bản ${result.data.version}.`,
        data: result.data,
      };
  }
}

async function readWorkingDraftResult(operation: WorkingDraftOperation) {
  const changed = () =>
    workingDraftConflict(
      'FORM_TEMPLATE_WORKING_DRAFT_CHANGED',
      'Bản nháp hoặc phiên bản đang dùng vừa thay đổi. Vui lòng tải lại.',
    );
  const result = await operation.catch((error: unknown) => {
    if (
      isTransactionWriteConflict(error) ||
      (error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002')
    ) {
      throw changed();
    }
    throw error;
  });

  switch (result.kind) {
    case 'ok':
      return result.data;
    case 'forbidden':
      throw new ForbiddenException({
        statusCode: 403,
        code: 'MISSING_PERMISSION',
        message:
          'Phân công đang chọn không có quyền thao tác trên bản nháp này.',
      });
    case 'not-found':
      throw new NotFoundException({
        statusCode: 404,
        code: 'FORM_TEMPLATE_WORKING_DRAFT_NOT_FOUND',
        message: 'Không tìm thấy mẫu biểu hoặc bản nháp đang xử lý.',
      });
    case 'changed':
      throw changed();
    case 'draft-exists':
      throw workingDraftConflict(
        'FORM_TEMPLATE_WORKING_DRAFT_EXISTS',
        'Mẫu đã có một bản nháp đang xử lý.',
      );
    case 'version-limit':
      throw workingDraftConflict(
        'FORM_TEMPLATE_VERSION_LIMIT',
        'Mẫu đã đạt giới hạn số phiên bản.',
      );
    case 'not-ready':
      throw new BadRequestException({
        statusCode: 400,
        code: 'FORM_TEMPLATE_WORKING_DRAFT_NOT_READY',
        message:
          'Lưu phiên bản mới có ít nhất một trường trước khi gửi kiểm duyệt.',
      });
  }
}

function templateUsageConflict(reactivating: boolean) {
  return new ConflictException({
    statusCode: 409,
    code: reactivating
      ? 'FORM_TEMPLATE_REACTIVATION_CONFLICT'
      : 'FORM_TEMPLATE_DEACTIVATION_CONFLICT',
    message: reactivating
      ? 'Mẫu không ở trạng thái đã ngừng sử dụng. Vui lòng tải lại danh sách.'
      : 'Mẫu không còn ở trạng thái đang sử dụng. Vui lòng tải lại danh sách.',
  });
}

function reviewNotFound() {
  return new NotFoundException({
    statusCode: 404,
    code: 'FORM_TEMPLATE_REVIEW_NOT_FOUND',
    message: 'Không tìm thấy mẫu chờ kiểm duyệt trong phạm vi của em.',
  });
}

function reviewChanged() {
  return new ConflictException({
    statusCode: 409,
    code: 'FORM_TEMPLATE_REVIEW_CHANGED',
    message:
      'Mẫu đã được xử lý hoặc lượt gửi đã thay đổi. Vui lòng tải lại hàng chờ.',
  });
}

@Injectable()
export class FormTemplatesService {
  constructor(private readonly forms: FormTemplatesRepository) {}

  async listTargetUnits(actorAssignmentId: string) {
    return { data: await this.forms.listTargetUnits(actorAssignmentId) };
  }

  async listPresets() {
    const presets = await this.forms.listPresets();
    const palette = presets.find(({ kind }) => kind === 'PALETTE');

    const starterTemplates = presets
      .filter(({ kind }) => kind === 'STARTER')
      .map(({ code, name, description, fields }) => ({
        code,
        name,
        description,
        fields,
      }));

    return {
      data: {
        fieldPalette: palette?.fields ?? [],
        starterTemplates,
      },
    };
  }

  async listDrafts(actorAssignmentId: string) {
    const drafts = await this.forms.listDrafts(actorAssignmentId);

    return {
      data: drafts.map(({ currentRevision, ...draft }) => ({
        ...draft,
        name: currentRevision.name,
        fieldCount: currentRevision._count.fields,
      })),
    };
  }

  async getDraft(id: string, actorAssignmentId: string, userId: string) {
    const draft = await this.forms.findDraft(id, actorAssignmentId, userId);

    if (!draft) throw draftNotFound();

    const { currentRevision, ...template } = draft;

    return {
      data: {
        ...template,
        name: currentRevision.name,
        fieldCount: currentRevision.fields.length,
        description: currentRevision.description,
        printConfig: currentRevision.printConfig,
        fields: currentRevision.fields,
        leaveDaysConfig: currentRevision.leaveDaysConfig,
      },
    };
  }

  async submitDraft(
    id: string,
    expectedVersion: number,
    actorAssignmentId: string,
  ) {
    const result = await this.forms.submitDraft(
      id,
      expectedVersion,
      actorAssignmentId,
    );

    switch (result.kind) {
      case 'not-found':
        throw draftNotFound();
      case 'empty':
        throw new BadRequestException({
          statusCode: 400,
          code: 'FORM_TEMPLATE_EMPTY_DRAFT',
          message: 'Thêm ít nhất một trường trước khi gửi kiểm duyệt.',
        });
      case 'version-conflict':
        throw new ConflictException({
          statusCode: 409,
          code: 'FORM_TEMPLATE_DRAFT_VERSION_CONFLICT',
          message:
            'Mẫu nháp đã có phiên bản mới. Vui lòng mở lại mẫu trước khi gửi.',
          currentVersion: result.currentVersion,
        });
      case 'changed':
        throw new ConflictException({
          statusCode: 409,
          code: 'FORM_TEMPLATE_DRAFT_CHANGED',
          message: 'Mẫu đã được gửi hoặc không còn ở trạng thái nháp.',
        });
      case 'submitted':
        return {
          code: 'FORM_TEMPLATE_SUBMITTED',
          message: 'Đã gửi mẫu đi kiểm duyệt.',
          data: result.data,
        };
    }
  }

  async listActiveTemplates(userId: string, actorAssignmentId: string) {
    const templates = await this.forms.listActiveTemplates(
      userId,
      actorAssignmentId,
    );
    if (templates === null) throw activeTemplateAssignmentForbidden();

    return {
      data: templates.map(({ currentRevision, ...template }) => ({
        ...template,
        name: currentRevision.name,
        description: currentRevision.description,
        workflowReady: !!currentRevision.workflows.length,
        approvalPath:
          currentRevision.workflows[0]?.steps.map((s) => s.name) ?? [],
        fieldCount: currentRevision._count.fields,
      })),
    };
  }

  async listLibraryUsage(userId: string, actorAssignmentId: string) {
    const data = await this.forms.listLibraryUsage(userId, actorAssignmentId);
    if (data === null) throw activeTemplateAssignmentForbidden();
    return { data };
  }

  async listManagedTemplates(userId: string, actorAssignmentId: string) {
    const templates = await this.forms.listManagedTemplates(
      userId,
      actorAssignmentId,
    );
    if (templates === null) throw managedTemplateForbidden();

    return {
      data: templates.map(({ currentRevision, workingDraft, ...template }) => ({
        ...template,
        name: currentRevision.name,
        fieldCount: currentRevision._count.fields,
        description: currentRevision.description,
        workflowReady: !!currentRevision.workflows.length,
        approvalPath:
          currentRevision.workflows[0]?.steps.map((s) => s.name) ?? [],
        ...(workingDraft?.status === 'RETURNED' &&
          workingDraft.authorAssignmentId === actorAssignmentId && {
            reviewComment: workingDraft.reviewComment,
          }),
        workingDraft: workingDraft && {
          version: workingDraft.version,
          status: workingDraft.status,
          isOwner: workingDraft.authorAssignmentId === actorAssignmentId,
        },
      })),
    };
  }

  deleteInitialDraft(
    id: string,
    expectedVersion: number,
    actorAssignmentId: string,
  ) {
    return draftDeletionResponse(
      this.forms.deleteInitialDraft(id, expectedVersion, actorAssignmentId),
    );
  }

  deleteWorkingDraft(
    id: string,
    expectedVersion: number,
    userId: string,
    actorAssignmentId: string,
  ) {
    return draftDeletionResponse(
      this.forms.deleteWorkingDraft(
        id,
        expectedVersion,
        userId,
        actorAssignmentId,
      ),
    );
  }

  publishInitialDraft(
    id: string,
    expectedVersion: number,
    userId: string,
    actorAssignmentId: string,
  ) {
    return publicationResponse(
      this.forms.publishInitialDraft(
        id,
        expectedVersion,
        userId,
        actorAssignmentId,
      ),
    );
  }

  publishWorkingDraft(
    id: string,
    expectedVersion: number,
    userId: string,
    actorAssignmentId: string,
  ) {
    return publicationResponse(
      this.forms.publishWorkingDraft(
        id,
        expectedVersion,
        userId,
        actorAssignmentId,
      ),
    );
  }

  async startWorkingDraft(
    id: string,
    expectedBaseVersion: number,
    userId: string,
    actorAssignmentId: string,
  ) {
    const data = await readWorkingDraftResult(
      this.forms.startWorkingDraft(
        id,
        expectedBaseVersion,
        userId,
        actorAssignmentId,
      ),
    );
    return {
      code: 'FORM_TEMPLATE_WORKING_DRAFT_CREATED',
      message: 'Đã mở bản nháp phiên bản mới.',
      data,
    };
  }

  async getWorkingDraft(id: string, userId: string, actorAssignmentId: string) {
    return {
      data: await readWorkingDraftResult(
        this.forms.getWorkingDraft(id, userId, actorAssignmentId),
      ),
    };
  }

  async saveWorkingDraft(
    id: string,
    input: SaveFormTemplateWorkingDraftDto,
    userId: string,
    actorAssignmentId: string,
  ) {
    assertValidFields(input.fields);
    const data = await readWorkingDraftResult(
      this.forms.saveWorkingDraft(id, input, userId, actorAssignmentId),
    );
    return {
      code: 'FORM_TEMPLATE_WORKING_DRAFT_UPDATED',
      message: 'Đã lưu phiên bản mới của bản nháp.',
      data,
    };
  }

  async submitWorkingDraft(
    id: string,
    expectedVersion: number,
    userId: string,
    actorAssignmentId: string,
  ) {
    const data = await readWorkingDraftResult(
      this.forms.submitWorkingDraft(
        id,
        expectedVersion,
        userId,
        actorAssignmentId,
      ),
    );
    return {
      code: 'FORM_TEMPLATE_SUBMITTED',
      message: 'Đã gửi phiên bản mới đi kiểm duyệt.',
      data,
    };
  }

  async getManagedTemplateHistory(
    id: string,
    userId: string,
    actorAssignmentId: string,
  ) {
    const result = await this.forms.findManagedTemplateHistory(
      id,
      userId,
      actorAssignmentId,
    );
    if (result.kind === 'forbidden') throw managedTemplateForbidden();
    if (result.kind === 'not-found') throw managedTemplateNotFound();

    const { code, currentRevision, auditLogs } = result.data;
    return {
      data: {
        id: result.data.id,
        code,
        name: currentRevision.name,
        events: auditLogs.map(({ actor, details, ...event }) => {
          const payload =
            details && typeof details === 'object' && !Array.isArray(details)
              ? details
              : undefined;
          const version = payload?.version;
          const comment = payload?.comment;
          return {
            ...event,
            actorName: actor.user.fullName,
            version: typeof version === 'number' ? version : null,
            comment: typeof comment === 'string' ? comment : null,
          };
        }),
      },
    };
  }

  async listManagedTemplateRevisions(
    id: string,
    userId: string,
    actorAssignmentId: string,
  ) {
    const result = await this.forms.findManagedTemplateRevisions(
      id,
      userId,
      actorAssignmentId,
    );
    if (result.kind === 'forbidden') throw managedTemplateForbidden();
    if (result.kind === 'not-found') throw managedTemplateNotFound();

    const { version: currentVersion, revisions, ...template } = result.data;
    return {
      data: {
        ...template,
        currentVersion,
        revisions: revisions.map(({ _count, ...revision }) => ({
          ...revision,
          fieldCount: _count.fields,
        })),
      },
    };
  }

  async getManagedTemplateRevision(
    id: string,
    version: number,
    userId: string,
    actorAssignmentId: string,
  ) {
    const result = await this.forms.findManagedTemplateRevision(
      id,
      version,
      userId,
      actorAssignmentId,
    );
    if (result.kind === 'forbidden') throw managedTemplateForbidden();
    if (result.kind === 'not-found') {
      throw new NotFoundException({
        statusCode: 404,
        code: 'FORM_TEMPLATE_MANAGED_REVISION_NOT_FOUND',
        message: 'Không tìm thấy phiên bản mẫu trong phạm vi quản lý của bạn.',
      });
    }

    return { data: result.data };
  }

  async getActiveTemplate(
    id: string,
    userId: string,
    actorAssignmentId: string,
  ) {
    const result = await this.forms.findActiveTemplate(
      id,
      userId,
      actorAssignmentId,
    );
    if (result.kind === 'forbidden') throw activeTemplateAssignmentForbidden();

    if (result.kind === 'not-found') {
      throw new NotFoundException({
        statusCode: 404,
        code: 'FORM_TEMPLATE_ACTIVE_NOT_FOUND',
        message: 'Không tìm thấy mẫu đã duyệt trong phạm vi của bạn.',
      });
    }

    const { currentRevision, ...template } = result.data;
    const leaveDaysConfig = readLeaveDaysConfig(
      currentRevision.leaveDaysConfig,
    );
    return {
      data: {
        ...template,
        name: currentRevision.name,
        fieldCount: currentRevision.fields.length,
        description: currentRevision.description,
        printConfig: currentRevision.printConfig,
        fields: currentRevision.fields,
        workflowReady: !!currentRevision.workflows.length,
        approvalSteps:
          currentRevision.workflows[0]?.steps.map((step) => ({
            name: step.name,
            conditional:
              Array.isArray(step.conditions) && step.conditions.length > 0,
          })) ?? [],
        dateRanges: formDateRanges(currentRevision.fields, leaveDaysConfig),
        leaveDaysConfig: leaveDaysConfig ?? null,
      },
    };
  }

  async listReviewQueue(userId: string, actorAssignmentId: string) {
    const queue = await this.forms.listReviewQueue(userId, actorAssignmentId);
    if (!queue) throw reviewForbidden();

    return {
      data: queue.map(({ currentRevision, ...template }) => ({
        fieldCount: currentRevision._count.fields,
        ...template,
        name: currentRevision.name,
      })),
    };
  }

  deactivateTemplate(id: string, userId: string, actorAssignmentId: string) {
    return this.changeTemplateUsage(id, userId, actorAssignmentId, 'INACTIVE');
  }

  reactivateTemplate(id: string, userId: string, actorAssignmentId: string) {
    return this.changeTemplateUsage(id, userId, actorAssignmentId, 'ACTIVE');
  }

  private async changeTemplateUsage(
    id: string,
    userId: string,
    actorAssignmentId: string,
    status: 'ACTIVE' | 'INACTIVE',
  ) {
    const reactivating = status === 'ACTIVE';
    const action = reactivating ? 'kích hoạt lại' : 'ngừng sử dụng';
    const result = await this.forms
      .changeTemplateUsage(id, userId, actorAssignmentId, status)
      .catch((error: unknown) => {
        if (isTransactionWriteConflict(error))
          throw templateUsageConflict(reactivating);
        throw error;
      });

    switch (result.kind) {
      case 'not-found':
        throw new NotFoundException({
          statusCode: 404,
          code: 'FORM_TEMPLATE_NOT_FOUND',
          message: 'Không tìm thấy mẫu biểu.',
        });
      case 'forbidden':
        throw new ForbiddenException({
          statusCode: 403,
          code: 'MISSING_PERMISSION',
          message: `Phân công đang chọn không có quyền ${action} mẫu này.`,
        });
      case 'inactive-unit':
        throw new ConflictException({
          statusCode: 409,
          code: 'FORM_TEMPLATE_TARGET_UNIT_INACTIVE',
          message: 'Đơn vị áp dụng của mẫu đã ngừng hoạt động.',
        });
      case 'conflict':
        throw templateUsageConflict(reactivating);
      case 'updated':
        return {
          code: reactivating
            ? 'FORM_TEMPLATE_REACTIVATED'
            : 'FORM_TEMPLATE_DEACTIVATED',
          message: reactivating
            ? 'Đã kích hoạt lại mẫu biểu.'
            : 'Đã ngừng sử dụng mẫu biểu.',
          data: result.data,
        };
    }
  }

  async getReviewDraft(id: string, userId: string, actorAssignmentId: string) {
    const result = await this.forms.findReviewDraft(
      id,
      userId,
      actorAssignmentId,
    );
    if (result.kind === 'forbidden') throw reviewForbidden();
    if (result.kind === 'not-found') throw reviewNotFound();

    const { currentRevision, ...template } = result.data;
    return { data: { ...template, ...currentRevision } };
  }

  async reviewDraft(
    id: string,
    input: ReviewFormTemplateDto,
    userId: string,
    actorAssignmentId: string,
  ) {
    const result = await this.forms
      .reviewDraft(id, input, userId, actorAssignmentId)
      .catch((error: unknown) => {
        if (isTransactionWriteConflict(error)) throw reviewChanged();
        throw error;
      });

    if (result.kind === 'forbidden') throw reviewForbidden();
    if (result.kind === 'not-found') throw reviewNotFound();
    if (result.kind === 'changed') throw reviewChanged();

    const approved = input.decision === 'APPROVE';
    return {
      code: approved ? 'FORM_TEMPLATE_APPROVED' : 'FORM_TEMPLATE_RETURNED',
      message: approved
        ? 'Đã duyệt mẫu biểu.'
        : 'Đã trả lại mẫu biểu kèm góp ý.',
      data: result.data,
    };
  }

  async updateDraft(
    id: string,
    draft: UpdateFormTemplateDraftDto,
    actorAssignmentId: string,
    userId: string,
  ) {
    assertValidFields(draft.fields);

    const result = await this.forms
      .updateDraft(id, draft, actorAssignmentId, userId)
      .catch((error: unknown) => {
        if (isTransactionWriteConflict(error)) throw targetUnitChanged();
        throw error;
      });

    if (result.kind === 'not-found') {
      throw draftNotFound();
    }

    if (result.kind === 'invalid-target') throw invalidTargetUnit();
    if (result.kind === 'version-conflict') {
      throw new ConflictException({
        statusCode: 409,
        code: 'FORM_TEMPLATE_DRAFT_VERSION_CONFLICT',
        message:
          'Mẫu nháp đã có phiên bản mới. Vui lòng mở lại mẫu trước khi lưu.',
        currentVersion: result.currentVersion,
      });
    }

    return {
      code: 'FORM_TEMPLATE_DRAFT_UPDATED',
      message: 'Đã lưu phiên bản mới của mẫu nháp.',
      data: {
        ...result.data,
        fieldCount: result.data.fields.length,
      },
    };
  }

  async createDraft(draft: CreateFormTemplateDto, actorAssignmentId: string) {
    assertValidFields(draft.fields);

    try {
      const data = await this.forms.createDraft(draft, actorAssignmentId);
      if (!data) throw invalidTargetUnit();
      return {
        code: 'FORM_TEMPLATE_CREATED',
        message: 'Đã lưu mẫu nháp.',
        data,
      };
    } catch (error) {
      if (isTransactionWriteConflict(error)) throw targetUnitChanged();
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException({
          statusCode: 409,
          code: 'FORM_TEMPLATE_CODE_TAKEN',
          message: 'Mã mẫu đã được sử dụng.',
        });
      }
      throw error;
    }
  }
}
