import { Transform, Type } from 'class-transformer';
import {
  IsNotEmpty,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { CreateRequestDraftDto } from '../dto/create-request-draft.dto';

export class RequestAiFillDto extends CreateRequestDraftDto {
  @Type(() => Object)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  message!: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID('4')
  requestId?: string;
}
