import { AiMeter, type Caller, type Usage } from './ai-meter';
import {
  BadGatewayException,
  GatewayTimeoutException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

type GeminiResponse = {
  usageMetadata?: Usage;
  promptFeedback?: { blockReason?: string };
  candidates?: {
    finishReason?: string;
    content?: { parts?: { thought?: boolean; text?: string }[] };
  }[];
};

export function invalidAiResponse() {
  return new BadGatewayException({
    code: 'AI_INVALID_RESPONSE',
    message: 'AI chưa trả bản nháp hợp lệ. Vui lòng thử lại.',
  });
}

function providerUnavailable() {
  return new ServiceUnavailableException({
    code: 'AI_PROVIDER_UNAVAILABLE',
    message: 'Dịch vụ AI đang bận hoặc gián đoạn. Vui lòng thử lại sau.',
  });
}

@Injectable()
export class GeminiStructuredClient {
  private readonly logger = new Logger(GeminiStructuredClient.name);

  constructor(
    private readonly config: ConfigService,
    private meter: AiMeter,
  ) {}

  async generate(
    caller: Caller,
    context: object,
    instructions: string,
    responseJsonSchema: object,
    maxOutputTokens: number,
  ): Promise<unknown> {
    const key = this.config.get<string>('GEMINI_API_KEY')?.trim();
    if (!key) {
      throw new ServiceUnavailableException({
        code: 'AI_NOT_CONFIGURED',
        message:
          'Máy chủ chưa có khóa Gemini. Vui lòng liên hệ quản trị viên để bật tính năng AI.',
      });
    }
    const model =
      this.config.get<string>('GEMINI_FORM_MODEL')?.trim() ||
      'gemini-3.5-flash-lite';
    const ticket = await this.meter.reserve(
      caller,
      model,
      Buffer.byteLength(
        JSON.stringify({ instructions, context, responseJsonSchema }),
      ) + 256,
    );
    const started = Date.now();
    let usage: Usage | undefined;
    let status = 'ERROR';
    try {
      const signal = AbortSignal.timeout(ticket.timeout * 1000);
      maxOutputTokens = Math.min(maxOutputTokens, ticket.cap);
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          redirect: 'error',
          headers: {
            'x-goog-api-key': key,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: instructions }] },
            contents: [
              { role: 'user', parts: [{ text: JSON.stringify(context) }] },
            ],
            generationConfig: {
              responseMimeType: 'application/json',
              responseJsonSchema,
              maxOutputTokens,
            },
          }),
          signal,
        },
      ).catch(() => {
        if (signal.aborted) throw this.timeout();
        this.logger.warn('Gemini request failed before receiving a response.');
        throw providerUnavailable();
      });

      if (!response.ok) {
        this.logger.warn(`Gemini returned HTTP ${response.status}.`);
        await response.body?.cancel().catch(() => undefined);
        throw providerUnavailable();
      }

      const payload = (await response.json().catch(() => {
        if (signal.aborted) throw this.timeout();
        throw invalidAiResponse();
      })) as GeminiResponse | null;
      usage = payload?.usageMetadata;
      const candidate = Array.isArray(payload?.candidates)
        ? payload.candidates[0]
        : undefined;
      if (
        payload?.promptFeedback?.blockReason ||
        candidate?.finishReason === 'SAFETY'
      ) {
        status = 'BLOCKED';
        return { status: 'blocked' };
      }
      const parts = candidate?.content?.parts;
      if (candidate?.finishReason !== 'STOP' || !Array.isArray(parts)) {
        throw invalidAiResponse();
      }
      const text = parts
        .filter(
          (part) => part && !part.thought && typeof part.text === 'string',
        )
        .map((part) => part.text)
        .join('');
      try {
        const parsed = JSON.parse(text) as unknown;
        status = 'OK';
        return parsed;
      } catch {
        throw invalidAiResponse();
      }
    } catch (e) {
      status =
        e instanceof GatewayTimeoutException
          ? 'TIMEOUT'
          : e instanceof BadGatewayException
            ? 'INVALID'
            : 'ERROR';
      throw e;
    } finally {
      await this.meter.finish(ticket, status, Date.now() - started, usage);
    }
  }
  private timeout() {
    return new GatewayTimeoutException({
      code: 'AI_PROVIDER_TIMEOUT',
      message: 'AI phản hồi quá lâu. Vui lòng thử lại.',
    });
  }
}
