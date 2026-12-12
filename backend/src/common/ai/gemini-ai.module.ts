import { Module } from '@nestjs/common';
import { GeminiStructuredClient } from './gemini-structured.client';

@Module({
  providers: [GeminiStructuredClient],
  exports: [GeminiStructuredClient],
})
export class GeminiAiModule {}
