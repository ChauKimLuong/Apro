import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isTransactionWriteConflict } from '../database/transaction-write-conflict';
import type { CreateRequestDraftDto } from './dto/create-request-draft.dto';
import type { UpdateRequestDraftDto } from './dto/update-request-draft.dto';
import { RequestsRepository } from './requests.repository';

function draftChanged() {
  return new ConflictException({
    statusCode: 409,
    code: 'REQUEST_DRAFT_CHANGED',
    message: 'Đơn nháp đã thay đổi. Vui lòng mở lại đơn trước khi lưu.',
  });
}

function draftAssignmentForbidden() {
  return new ForbiddenException({
    statusCode: 403,
    code: 'REQUEST_DRAFT_ASSIGNMENT_UNAVAILABLE',
    message: 'Vui lòng chọn lại phân công đang thao tác.',
  });
}

@Injectable()
export class RequestsService {
  constructor(private readonly requests: RequestsRepository) {}

  async listDrafts(userId: string, actorAssignmentId: string) {
    const result = await this.requests.listDrafts(userId, actorAssignmentId);
    if (result.kind === 'forbidden') throw draftAssignmentForbidden();

    return {
      data: result.drafts.map(({ templateRevision, ...draft }) => ({
        ...draft,
        templateName: templateRevision.name,
      })),
    };
  }

  async getDraft(id: string, userId: string, actorAssignmentId: string) {
    const result = await this.requests.findDraft(id, userId, actorAssignmentId);
    if (result.kind === 'forbidden') throw draftAssignmentForbidden();
    if (result.kind === 'not_found') {
      throw new NotFoundException({
        statusCode: 404,
        code: 'REQUEST_DRAFT_NOT_FOUND',
        message: 'Không tìm thấy đơn nháp. Vui lòng kiểm tra lại danh sách.',
      });
    }
    return { request: result.draft, canEdit: result.canEdit };
  }

  async createDraft(
    input: CreateRequestDraftDto,
    userId: string,
    actorAssignmentId: string,
  ) {
    const result = await this.requests
      .createDraft(input, userId, actorAssignmentId)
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
      case 'created':
        return { message: 'Đã tạo đơn nháp.', request: result.draft };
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
          message: 'Đơn này đã rời trạng thái nháp và không thể lưu thêm.',
        });
      case 'stale':
        throw draftChanged();
      case 'invalid_values':
        throw new BadRequestException({
          statusCode: 400,
          code: 'REQUEST_DRAFT_VALUES_INVALID',
          message: 'Vui lòng kiểm tra lại dữ liệu đã nhập.',
          errors: result.errors,
        });
      case 'saved':
        return { message: 'Đã lưu đơn nháp.', request: result.request };
    }
  }
}
