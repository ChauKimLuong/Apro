import { PickType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import { IsObject, ValidateIf } from 'class-validator';
import { UpdateRequestDraftDto } from './update-request-draft.dto';

export class SubmitRequestDraftDto extends PickType(UpdateRequestDraftDto, [
  'expectedDraftVersion',
] as const) {
  @Type(() => Object)
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsObject({ message: 'Dữ liệu đơn phải được gửi dưới dạng đối tượng.' })
  values?: Record<string, unknown>;
}
