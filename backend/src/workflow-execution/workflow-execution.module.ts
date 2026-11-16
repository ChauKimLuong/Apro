import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module';
import { WorkflowApproverResolver } from './workflow-approver-resolver';
import { WorkflowExecutionService } from './workflow-execution.service';

@Module({
  imports: [AuthorizationModule],
  providers: [WorkflowApproverResolver, WorkflowExecutionService],
  exports: [WorkflowExecutionService],
})
export class WorkflowExecutionModule {}
