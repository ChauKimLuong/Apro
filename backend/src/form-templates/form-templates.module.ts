import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { GeminiAiModule } from '../common/ai/gemini-ai.module';
import { DatabaseModule } from '../database/database.module';
import { AiFormDraftController } from './ai/ai-form-draft.controller';
import { AiFormDraftService } from './ai/ai-form-draft.service';
import { FormTemplatesController } from './form-templates.controller';
import { FormTemplatesRepository } from './form-templates.repository';
import { FormTemplatesService } from './form-templates.service';
import {
  AiFormDraftGuard,
  FormCreateGuard,
  FormUpdateGuard,
} from './guards/form-assignment-permission.guard';

@Module({
  imports: [AuthModule, AuthorizationModule, DatabaseModule, GeminiAiModule],
  controllers: [FormTemplatesController, AiFormDraftController],
  providers: [
    AiFormDraftService,
    FormTemplatesService,
    FormTemplatesRepository,
    AiFormDraftGuard,
    FormCreateGuard,
    FormUpdateGuard,
  ],
})
export class FormTemplatesModule {}
