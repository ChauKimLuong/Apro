import {
  BadGatewayException,
  GatewayTimeoutException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

type GeminiResponse = {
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

  constructor(private readonly config: ConfigService) {}

  async generate(
    context: object,
    instructions: string,
    responseJsonSchema: object,
    maxOutputTokens: number,
  ): Promise<unknown> {
    const key = this.config.get<string>('GEMINI_API_KEY')?.trim();
    if (!key) {
      throw new ServiceUnavailableException({
        code: 'AI_NOT_CONFIGURED',
        message: 'Tính năng AI chưa được cấu hình.',
      });
    }
    const model =
      this.config.get<string>('GEMINI_FORM_MODEL')?.trim() ||
      'gemini-3.5-flash-lite';
    const signal = AbortSignal.timeout(12_000);
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        redirect: 'error',
        headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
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
    const candidate = Array.isArray(payload?.candidates)
      ? payload.candidates[0]
      : undefined;
    if (
      payload?.promptFeedback?.blockReason ||
      candidate?.finishReason === 'SAFETY'
    ) {
      return { status: 'blocked' };
    }
    const parts = candidate?.content?.parts;
    if (candidate?.finishReason !== 'STOP' || !Array.isArray(parts)) {
      throw invalidAiResponse();
    }
    const text = parts
      .filter((part) => part && !part.thought && typeof part.text === 'string')
      .map((part) => part.text)
      .join('');
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw invalidAiResponse();
    }
  }

  private timeout() {
    return new GatewayTimeoutException({
      code: 'AI_PROVIDER_TIMEOUT',
      message: 'AI phản hồi quá lâu. Vui lòng thử lại.',
    });
  }
}
