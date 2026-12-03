import { Type } from 'class-transformer';
import {
  Allow,
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsString,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { conditionOperators } from '../workflow-conditions';

class WorkflowConditionDto {
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng chọn trường biểu mẫu.' })
  fieldKey!: string;

  @IsIn(conditionOperators, { message: 'Vui lòng chọn phép so sánh hợp lệ.' })
  operator!: string;

  @Allow()
  value!: unknown;
}

export class UpdateWorkflowConditionsDto {
  @IsIn(['ALL', 'ANY'], { message: 'Vui lòng chọn cách kết hợp điều kiện.' })
  conditionMode!: 'ALL' | 'ANY';

  @ValidateIf((_, value: unknown) => value !== null)
  @IsArray()
  @ArrayNotEmpty({ message: 'Vui lòng thêm điều kiện hoặc chọn luôn chạy.' })
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => WorkflowConditionDto)
  conditions!: WorkflowConditionDto[] | null;
}
