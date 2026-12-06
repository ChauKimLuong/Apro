import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { DatabaseModule } from '../database/database.module';
import { ApprovalInboxController } from './approval-inbox.controller';
import { ApprovalInboxRepository } from './approval-inbox.repository';
import { ApprovalInboxService } from './approval-inbox.service';
import { WorkflowApproverResolver } from './workflow-approver-resolver';
import { WorkflowExecutionService } from './workflow-execution.service';

@Module({
  imports: [AuthModule, AuthorizationModule, DatabaseModule],
  controllers: [ApprovalInboxController],
  providers: [
    ApprovalInboxRepository,
    ApprovalInboxService,
    WorkflowApproverResolver,
    WorkflowExecutionService,
  ],
  exports: [WorkflowExecutionService],
})
export class WorkflowExecutionModule {}
