import { Transform, Type } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class RejectTaskDto {
  @Type(() => Object)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'Lý do từ chối phải là văn bản.' })
  @IsNotEmpty({ message: 'Vui lòng nhập lý do từ chối.' })
  @MaxLength(1000, { message: 'Lý do từ chối tối đa 1.000 ký tự.' })
  reason!: string;
}
