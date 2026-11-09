import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isTransactionWriteConflict } from '../database/transaction-write-conflict';
import type { CreateRequestDraftDto } from './dto/create-request-draft.dto';
import { RequestsRepository } from './requests.repository';

@Injectable()
export class RequestsService {
  constructor(private readonly requests: RequestsRepository) {}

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
}
