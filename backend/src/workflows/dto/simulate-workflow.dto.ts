import { IsObject, IsUUID } from 'class-validator';
export class SimulateWorkflowDto {
  @IsUUID('4')
  requesterAssignmentId!: string;
  @IsObject()
  values!: Record<string, unknown>;
}
