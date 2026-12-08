import { Transform, Type } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class RequestRevisionDto {
  @Type(() => Object)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'Nội dung cần bổ sung phải là văn bản.' })
  @IsNotEmpty({ message: 'Vui lòng nhập nội dung cần bổ sung.' })
  @MaxLength(1000, { message: 'Nội dung cần bổ sung tối đa 1.000 ký tự.' })
  reason!: string;
}
