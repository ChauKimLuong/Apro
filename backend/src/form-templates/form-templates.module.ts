import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { DatabaseModule } from '../database/database.module';
import { AiFormDraftController } from './ai/ai-form-draft.controller';
import { AiFormDraftService } from './ai/ai-form-draft.service';
import { GeminiFormDraftClient } from './ai/gemini-form-draft.client';
import { FormTemplatesController } from './form-templates.controller';
import { FormTemplatesRepository } from './form-templates.repository';
import { FormTemplatesService } from './form-templates.service';
import {
  FormCreateGuard,
  FormUpdateGuard,
} from './guards/form-assignment-permission.guard';

@Module({
  imports: [AuthModule, AuthorizationModule, DatabaseModule],
  controllers: [FormTemplatesController, AiFormDraftController],
  providers: [
    AiFormDraftService,
    GeminiFormDraftClient,
    FormTemplatesService,
    FormTemplatesRepository,
    FormCreateGuard,
    FormUpdateGuard,
  ],
})
export class FormTemplatesModule {}
