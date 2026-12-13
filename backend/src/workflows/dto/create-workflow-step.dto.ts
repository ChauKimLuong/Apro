import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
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

  @IsOptional()
  @IsUUID('4')
  fallbackAssignmentId?: string;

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

class WorkflowStepSlaDto {
  @IsInt({ message: 'Thời hạn duyệt phải là số phút nguyên.' })
  @Min(1, { message: 'Thời hạn duyệt phải từ 1 phút trở lên.' })
  @Max(2_147_483_647, { message: 'Thời hạn duyệt vượt quá giới hạn.' })
  slaMinutes!: number | null;

  @IsOptional()
  @IsInt({ message: 'Số phút nhắc trước phải là số nguyên.' })
  @Min(1, { message: 'Số phút nhắc trước phải từ 1 trở lên.' })
  remindBeforeMinutes?: number | null;

  @IsOptional()
  @IsUUID('4', {
    message: 'Vui lòng chọn lại phân công nhận cảnh báo quá hạn.',
  })
  escalationAssignmentId?: string | null;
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

  @IsOptional()
  @IsObject({ message: 'Cấu hình thời hạn duyệt không hợp lệ.' })
  @ValidateNested()
  @Type(() => WorkflowStepSlaDto)
  sla?: WorkflowStepSlaDto | null;
}
