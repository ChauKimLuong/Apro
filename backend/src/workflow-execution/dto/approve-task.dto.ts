import { Type } from 'class-transformer';
import { IsString, MaxLength, ValidateIf } from 'class-validator';

export class ApproveTaskDto {
  @Type(() => Object)
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsString({ message: 'Góp ý phải là văn bản.' })
  @MaxLength(1000, { message: 'Góp ý tối đa 1.000 ký tự.' })
  comment?: string;

  @Type(() => Object)
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(1000)
  feedback?: string;
}
