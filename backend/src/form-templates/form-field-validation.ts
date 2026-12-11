import { BadRequestException } from '@nestjs/common';
import type { CreateFormFieldDto } from './dto/create-form-template.dto';

export function assertValidFields(fields: CreateFormFieldDto[]) {
  const keys = new Set<string>();

  for (const field of fields) {
    if (keys.has(field.key)) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'DUPLICATE_FORM_FIELD_KEY',
        message: `Mã trường "${field.key}" đã xuất hiện trong mẫu.`,
      });
    }
    keys.add(field.key);

    const hasOptions = (field.options?.length ?? 0) > 0;
    if ((field.type === 'SELECT') !== hasOptions) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_FORM_FIELD_OPTIONS',
        message:
          field.type === 'SELECT'
            ? `Trường "${field.key}" cần ít nhất một lựa chọn.`
            : `Trường "${field.key}" chỉ có thể có lựa chọn khi dùng kiểu SELECT.`,
      });
    }
  }
}
