import { IsInt, IsUUID, Max, Min } from 'class-validator';

const invalidVersion = 'Vui lòng chọn một phiên bản mẫu hợp lệ.';

export class CreateWorkflowDto {
  @IsUUID('4', { message: 'Vui lòng chọn lại mẫu biểu từ danh sách.' })
  formTemplateId!: string;

  @IsInt({ message: invalidVersion })
  @Min(1, { message: invalidVersion })
  @Max(2_147_483_647, { message: invalidVersion })
  templateVersion!: number;
}
