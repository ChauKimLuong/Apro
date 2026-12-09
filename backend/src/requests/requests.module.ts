import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { DatabaseModule } from '../database/database.module';
import { WorkflowExecutionModule } from '../workflow-execution/workflow-execution.module';
import { RequestAttachmentsController } from './request-attachments.controller';
import { RequestAttachmentsRepository } from './request-attachments.repository';
import { RequestAttachmentsService } from './request-attachments.service';
import { RequestsController } from './requests.controller';
import { RequestsRepository } from './requests.repository';
import { RequestsService } from './requests.service';

@Module({
  imports: [
    AuthModule,
    AuthorizationModule,
    DatabaseModule,
    WorkflowExecutionModule,
  ],
  controllers: [RequestsController, RequestAttachmentsController],
  providers: [
    RequestsService,
    RequestsRepository,
    RequestAttachmentsService,
    RequestAttachmentsRepository,
  ],
})
export class RequestsModule {}
