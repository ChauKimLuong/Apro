import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsObject,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export type ApproverRule =
  { type: 'DIRECT_MANAGER' } | { type: 'ASSIGNMENT'; assignmentId: string };

class ApproverRuleDto {
  @IsIn(['DIRECT_MANAGER', 'ASSIGNMENT'], {
    message: 'Vui lòng chọn cách xác định người duyệt.',
  })
  type!: ApproverRule['type'];

  @ValidateIf((rule: ApproverRuleDto) => rule.type === 'ASSIGNMENT')
  @IsUUID('4', { message: 'Vui lòng chọn lại phân công người duyệt.' })
  assignmentId?: string;
}

export class CreateWorkflowStepDto {
  @IsString({ message: 'Vui lòng nhập tên bước duyệt.' })
  @Matches(/\S/, { message: 'Vui lòng nhập tên bước duyệt.' })
  @MaxLength(120, { message: 'Tên bước duyệt dài tối đa 120 ký tự.' })
  name!: string;

  @IsIn(['ALL', 'ANY'], { message: 'Vui lòng chọn chế độ duyệt.' })
  mode!: 'ALL' | 'ANY';

  @IsArray({ message: 'Vui lòng chọn danh sách quy tắc người duyệt.' })
  @ArrayNotEmpty({ message: 'Vui lòng chọn ít nhất một quy tắc người duyệt.' })
  @IsObject({ each: true, message: 'Quy tắc người duyệt không hợp lệ.' })
  @ValidateNested({ each: true })
  @Type(() => ApproverRuleDto)
  approverRules!: ApproverRuleDto[];
}
