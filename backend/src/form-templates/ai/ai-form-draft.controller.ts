import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { AuthenticatedRequest } from '../../auth/auth-session';
import { AuthSessionGuard } from '../../auth/guards/auth-session.guard';
import { FormCreateGuard } from '../guards/form-assignment-permission.guard';
import { GenerateAiFormDraftDto } from './ai-form-draft.dto';
import { AiFormDraftService } from './ai-form-draft.service';

@Controller('form-templates/ai-draft')
export class AiFormDraftController {
  constructor(private readonly aiDrafts: AiFormDraftService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthSessionGuard, FormCreateGuard, ThrottlerGuard)
  @Throttle({
    default: {
      limit: 5,
      ttl: 60_000,
      getTracker: (_request, context) =>
        context.switchToHttp().getRequest<AuthenticatedRequest>().authUser.id,
    },
  })
  async generate(@Body() input: GenerateAiFormDraftDto) {
    return { data: await this.aiDrafts.generate(input) };
  }
}
