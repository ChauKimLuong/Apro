import { DatabaseModule } from '../../database/database.module';
import { AiMeter } from './ai-meter';
import { Module } from '@nestjs/common';
import { GeminiStructuredClient } from './gemini-structured.client';

@Module({
  imports: [DatabaseModule],
  providers: [AiMeter, GeminiStructuredClient],
  exports: [AiMeter, GeminiStructuredClient],
})
export class GeminiAiModule {}
