import { CommentsController } from './comments.controller';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { GeminiAiModule } from '../common/ai/gemini-ai.module';
import { DatabaseModule } from '../database/database.module';
import { WorkflowExecutionModule } from '../workflow-execution/workflow-execution.module';
import { RequestAttachmentsController } from './request-attachments.controller';
import { RequestAttachmentsRepository } from './request-attachments.repository';
import { RequestAttachmentsService } from './request-attachments.service';
import { RequestsController } from './requests.controller';
import { RequestsRepository } from './requests.repository';
import { RequestsService } from './requests.service';
import { RequestAiFillService } from './ai/request-ai-fill.service';
import { RequestLookupController } from './request-lookup.controller';

@Module({
  imports: [
    AuthModule,
    AuthorizationModule,
    DatabaseModule,
    GeminiAiModule,
    WorkflowExecutionModule,
  ],
  controllers: [
    CommentsController,
    RequestsController,
    RequestLookupController,
    RequestAttachmentsController,
  ],
  providers: [
    RequestsService,
    RequestAiFillService,
    RequestsRepository,
    RequestAttachmentsService,
    RequestAttachmentsRepository,
  ],
})
export class RequestsModule {}
