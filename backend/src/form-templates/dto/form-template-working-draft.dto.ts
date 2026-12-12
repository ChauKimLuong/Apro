import { PickType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import { UpdateFormTemplateDraftDto } from './update-form-template-draft.dto';

export class StartFormTemplateWorkingDraftDto {
  @Type(() => Object)
  @IsInt({ message: 'Phiên bản mẫu phải là số nguyên.' })
  @Min(1, { message: 'Phiên bản mẫu phải lớn hơn 0.' })
  @Max(2_147_483_647, { message: 'Phiên bản mẫu không hợp lệ.' })
  expectedBaseVersion!: number;
}

export class SaveFormTemplateWorkingDraftDto extends PickType(
  UpdateFormTemplateDraftDto,
  [
    'expectedVersion',
    'name',
    'fields',
    'leaveDaysConfig',
    'description',
    'printConfig',
  ] as const,
) {}
