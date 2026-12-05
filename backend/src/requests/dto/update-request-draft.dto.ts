import { Type } from 'class-transformer';
import { IsInt, IsObject, Max, Min } from 'class-validator';

export class UpdateRequestDraftDto {
  @Type(() => Object)
  @IsInt({ message: 'Phiên bản đơn nháp phải là số nguyên.' })
  @Min(1, { message: 'Vui lòng mở lại đơn nháp.' })
  @Max(2_147_483_646, { message: 'Phiên bản đơn nháp không hợp lệ.' })
  expectedDraftVersion!: number;

  @Type(() => Object)
  @IsObject({ message: 'Dữ liệu đơn phải được gửi dưới dạng đối tượng.' })
  values!: Record<string, unknown>;
}
