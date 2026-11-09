import { PickType } from '@nestjs/mapped-types';
import { UpdateRequestDraftDto } from './update-request-draft.dto';

export class SubmitRequestDraftDto extends PickType(UpdateRequestDraftDto, [
  'expectedDraftVersion',
] as const) {}
