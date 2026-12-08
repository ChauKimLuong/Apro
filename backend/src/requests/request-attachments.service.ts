import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  prepareAttachments,
  streamAttachment,
  type IncomingAttachment,
} from '../common/files/request-attachment';
import { RequestAttachmentsRepository } from './request-attachments.repository';

function attachmentNotFound() {
  return new NotFoundException({
    statusCode: 404,
    code: 'REQUEST_ATTACHMENT_NOT_FOUND',
    message: 'Không tìm thấy đơn hoặc tệp đính kèm trong phạm vi của bạn.',
  });
}

@Injectable()
export class RequestAttachmentsService {
  constructor(private readonly attachments: RequestAttachmentsRepository) {}

  upload(
    requestId: string,
    version: number,
    userId: string,
    assignmentId: string,
    incoming: IncomingAttachment[] = [],
  ) {
    const files = prepareAttachments(incoming);
    if (!files.length) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'ATTACHMENT_REQUIRED',
        message: 'Vui lòng chọn tệp đính kèm.',
      });
    }
    return this.changeDraftFiles(requestId, version, userId, assignmentId, {
      files,
    });
  }

  archive(
    requestId: string,
    attachmentId: string,
    version: number,
    userId: string,
    assignmentId: string,
  ) {
    return this.changeDraftFiles(requestId, version, userId, assignmentId, {
      archiveId: attachmentId,
    });
  }

  private async changeDraftFiles(
    ...args: Parameters<RequestAttachmentsRepository['changeDraftFiles']>
  ) {
    const result = await this.attachments.changeDraftFiles(...args);
    switch (result.kind) {
      case 'changed':
        return result.result;
      case 'forbidden':
        throw new ForbiddenException({
          statusCode: 403,
          code: 'ATTACHMENT_WRITE_FORBIDDEN',
          message: 'Phân công đang chọn không có quyền sửa tệp đính kèm.',
        });
      case 'not_found':
        throw attachmentNotFound();
      case 'not_editable':
      case 'stale':
        throw new ConflictException({
          statusCode: 409,
          code:
            result.kind === 'stale'
              ? 'REQUEST_DRAFT_CHANGED'
              : 'REQUEST_DRAFT_NOT_EDITABLE',
          message:
            result.kind === 'stale'
              ? 'Đơn đã thay đổi. Vui lòng tải lại trước khi sửa tệp đính kèm.'
              : 'Đơn hiện không ở trạng thái có thể sửa tệp đính kèm.',
        });
      case 'file_limit':
        throw new BadRequestException({
          statusCode: 400,
          code: 'ATTACHMENT_LIMIT',
          message: 'Mỗi đơn có thể đính kèm tối đa 5 tệp đang sử dụng.',
        });
    }
  }

  async download(
    ...args: Parameters<RequestAttachmentsRepository['findOwnerFile']>
  ) {
    const result = await this.attachments.findOwnerFile(...args);
    if (result.kind === 'forbidden') {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'ATTACHMENT_READ_FORBIDDEN',
        message: 'Phân công đang chọn không thể xem tệp đính kèm.',
      });
    }
    if (result.kind === 'not_found') throw attachmentNotFound();
    return streamAttachment(result.file);
  }
}
