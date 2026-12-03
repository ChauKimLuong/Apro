import { IsUUID } from 'class-validator';

export class ListWorkflowsQueryDto {
  @IsUUID('4', { message: 'Vui lòng chọn lại mẫu biểu từ danh sách.' })
  formTemplateId!: string;
}
