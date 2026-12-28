import { Req } from '@nestjs/common';
import { readActorAssignmentId } from '../../authorization/assignment-context';
import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../../auth/auth-session';
import { AuthSessionGuard } from '../../auth/guards/auth-session.guard';
import { AiFormDraftGuard } from '../guards/form-assignment-permission.guard';
import { GenerateAiFormDraftDto } from './ai-form-draft.dto';
import { AiFormDraftService } from './ai-form-draft.service';

@Controller('form-templates/ai-draft')
export class AiFormDraftController {
  constructor(private readonly aiDrafts: AiFormDraftService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthSessionGuard, AiFormDraftGuard)
  async generate(
    @Req() req: AuthenticatedRequest,
    @Body() input: GenerateAiFormDraftDto,
  ) {
    return {
      data: await this.aiDrafts.generate(
        input,
        req.authUser.id,
        readActorAssignmentId(req),
      ),
    };
  }
}
