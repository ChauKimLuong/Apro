import { IntersectionType, PickType } from '@nestjs/mapped-types';
import { IsUUID, ValidateIf } from 'class-validator';
import { CreateRequestDraftDto } from './create-request-draft.dto';
import { UpdateRequestDraftDto } from './update-request-draft.dto';

export class SubmitNewRequestDto extends IntersectionType(
  PickType(CreateRequestDraftDto, [
    'formTemplateId',
    'templateVersion',
  ] as const),
  PickType(UpdateRequestDraftDto, ['values'] as const),
) {
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsUUID('4', { message: 'Mã yêu cầu gửi đơn không hợp lệ.' })
  requestId?: string;
}
