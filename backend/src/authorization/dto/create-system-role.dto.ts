import { Transform, Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { PermissionCode } from '../../generated/prisma/client';

export class CreateSystemRoleDto {
  @Type(() => Object)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @Length(2, 40, { message: 'Mã vai trò phải có từ 2 đến 40 ký tự.' })
  @Matches(/^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/, {
    message:
      'Mã vai trò phải bắt đầu bằng chữ và chỉ dùng chữ, số hoặc dấu gạch dưới.',
  })
  code!: string;

  @Type(() => Object)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'Vui lòng nhập tên vai trò.' })
  @Length(2, 100, { message: 'Tên vai trò phải có từ 2 đến 100 ký tự.' })
  name!: string;

  @Type(() => Object)
  @IsOptional()
  @IsString({ message: 'Mô tả phải là văn bản.' })
  @MaxLength(500, { message: 'Mô tả tối đa 500 ký tự.' })
  description?: string | null;

  @Type(() => Object)
  @IsArray({ message: 'Vui lòng chọn quyền từ danh mục.' })
  @ArrayNotEmpty({ message: 'Vui lòng chọn ít nhất một quyền.' })
  @ArrayUnique({ message: 'Mỗi quyền chỉ được chọn một lần.' })
  @IsEnum(PermissionCode, {
    each: true,
    message: 'Danh sách có mã quyền không hợp lệ.',
  })
  permissionCodes!: PermissionCode[];
}
