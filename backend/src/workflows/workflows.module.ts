import { WorkflowApproverResolver } from '../workflow-execution/workflow-approver-resolver';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { DatabaseModule } from '../database/database.module';
import { WorkflowsController } from './workflows.controller';
import { WorkflowsRepository } from './workflows.repository';
import { WorkflowsService } from './workflows.service';

@Module({
  imports: [AuthModule, AuthorizationModule, DatabaseModule],
  controllers: [WorkflowsController],
  providers: [WorkflowApproverResolver, WorkflowsService, WorkflowsRepository],
})
export class WorkflowsModule {}
