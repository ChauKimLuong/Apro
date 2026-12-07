import { Type } from 'class-transformer';
import { IsBoolean } from 'class-validator';

export class UpdateSystemRoleStatusDto {
  @Type(() => Object)
  @IsBoolean({ message: 'Vui lòng chọn ngừng hoặc kích hoạt lại vai trò.' })
  isActive!: boolean;
}
