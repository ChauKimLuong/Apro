import { Type } from 'class-transformer';
import { IsInt, IsUUID, Max, Min } from 'class-validator';

export class CreateRequestDraftDto {
  @IsUUID('4', { message: 'Vui lòng chọn lại mẫu từ danh sách.' })
  formTemplateId!: string;

  @Type(() => Object)
  @IsInt({ message: 'Phiên bản mẫu phải là số nguyên.' })
  @Min(1, { message: 'Vui lòng chọn lại phiên bản mẫu.' })
  @Max(2_147_483_647, { message: 'Phiên bản mẫu không hợp lệ.' })
  templateVersion!: number;
}
