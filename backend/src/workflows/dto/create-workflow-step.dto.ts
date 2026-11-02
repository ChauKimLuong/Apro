import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import { approverRuleTypes, type ApproverRule } from '../workflow-approvers';

class ApproverRuleDto {
  @IsIn(approverRuleTypes, {
    message: 'Vui lòng chọn cách xác định người duyệt.',
  })
  type!: ApproverRule['type'];

  @ValidateIf((rule: ApproverRuleDto) => rule.type === 'ASSIGNMENT')
  @IsUUID('4', { message: 'Vui lòng chọn lại phân công người duyệt.' })
  assignmentId?: string;

  @ValidateIf((rule: ApproverRuleDto) => rule.type === 'MANAGER_LEVEL')
  @IsInt({ message: 'Số cấp quản lý phải là số nguyên.' })
  @Min(1, { message: 'Chọn cấp quản lý từ 1 trở lên.' })
  level?: unknown;

  @ValidateIf((rule: ApproverRuleDto) => rule.type === 'POSITION')
  @IsUUID('4', { message: 'Vui lòng chọn lại chức danh người duyệt.' })
  positionId?: string;

  @ValidateIf((rule: ApproverRuleDto) => rule.type === 'ROLE')
  @IsUUID('4', { message: 'Vui lòng chọn lại vai trò người duyệt.' })
  roleId?: string;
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
