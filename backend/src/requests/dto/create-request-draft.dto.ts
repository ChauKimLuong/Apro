import { Type } from 'class-transformer';
import { IsInt, IsObject, IsUUID, Max, Min, ValidateIf } from 'class-validator';

export class CreateRequestDraftDto {
  @IsUUID('4', { message: 'Vui lòng chọn lại mẫu từ danh sách.' })
  formTemplateId!: string;

  @Type(() => Object)
  @IsInt({ message: 'Phiên bản mẫu phải là số nguyên.' })
  @Min(1, { message: 'Vui lòng chọn lại phiên bản mẫu.' })
  @Max(2_147_483_647, { message: 'Phiên bản mẫu không hợp lệ.' })
  templateVersion!: number;

  @Type(() => Object)
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsObject({ message: 'Dữ liệu đơn phải được gửi dưới dạng đối tượng.' })
  values?: Record<string, unknown>;
}
