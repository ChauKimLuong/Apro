import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  GeminiStructuredClient,
  invalidAiResponse as invalidAiDraft,
} from '../../common/ai/gemini-structured.client';
import { requesterFields } from '../../common/forms/requester-fields';
import { assertValidFields } from '../form-field-validation';
import {
  AiFormDraftDto,
  type GenerateAiFormDraftDto,
} from './ai-form-draft.dto';
import {
  aiFormDraftInstructions,
  aiFormDraftSchema,
} from './ai-form-draft.prompt';

const clarificationQuestions = {
  create: 'Mẫu đơn này dùng cho việc gì?',
  edit: 'Bạn muốn thay đổi phần nào của mẫu đang soạn?',
};
const blocked = {
  status: 'blocked',
  message: 'Yêu cầu chứa nội dung không phù hợp để tạo mẫu đơn nội bộ.',
} as const;
const credential =
  '(?:mat khau|password|(?:ma )?otp|ma (?:pin|khoi phuc|xac minh|xac thuc|bao mat)|pin|passcode|api key|access token|recovery code|verification code)';
const credentialLabel = new RegExp(`^(?:(?:current|new|old) )?${credential}$`);
const credentialRequest = new RegExp(
  `\\b(?:${credential} (?:hien tai|cu|moi|tam thoi|dang dung)|(?:nhap|cung cap|gui|dien|enter|provide|submit)(?: (?:lai|your|the|current|new|old))? ${credential})\\b`,
);

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

// Catch explicit labels requesting credentials while allowing labels about reset issues.
function requestsCredential(label: string) {
  const text = label
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return credentialLabel.test(text) || credentialRequest.test(text);
}

@Injectable()
export class AiFormDraftService {
  constructor(private readonly gemini: GeminiStructuredClient) {}

  async generate(
    input: GenerateAiFormDraftDto,
    user: string,
    assignment: string,
  ) {
    const currentDraft = input.currentDraft;
    if (currentDraft) assertValidFields(currentDraft.fields);
    const question = currentDraft
      ? clarificationQuestions.edit
      : clarificationQuestions.create;

    const result = await this.gemini.generate(
      { user, assignment, feature: 'form' },
      {
        message: input.message,
        ...(currentDraft && { currentDraft }),
        ...(input.previousMessage && {
          clarification: { previousMessage: input.previousMessage, question },
        }),
      },
      aiFormDraftInstructions,
      aiFormDraftSchema,
      8192,
    );

    if (!isRecord(result)) throw invalidAiDraft();
    switch (result.status) {
      case 'needs_clarification':
        return { status: 'needs_clarification', message: question } as const;
      case 'out_of_scope':
        return {
          status: 'out_of_scope',
          message: 'AI chỉ hỗ trợ đề xuất cấu trúc mẫu đơn nội bộ.',
        } as const;
      case 'blocked':
        return blocked;
      case 'draft':
        return this.prepareDraft(result, currentDraft);
      default:
        throw invalidAiDraft();
    }
  }

  private prepareDraft(
    result: Record<string, unknown>,
    currentDraft: AiFormDraftDto | undefined,
  ) {
    const { name, fields, notes } = result;
    if (
      typeof name !== 'string' ||
      !Array.isArray(fields) ||
      fields.length > 50 ||
      (!currentDraft && fields.length === 0) ||
      !Array.isArray(notes) ||
      notes.length > 6 ||
      notes.some(
        (note) => typeof note !== 'string' || !note.trim() || note.length > 300,
      )
    ) {
      throw invalidAiDraft();
    }
    const existingKeys = new Set(
      currentDraft?.fields.map((field) => field.key),
    );
    const draftFields = fields.map((field: unknown) => {
      if (
        !isRecord(field) ||
        typeof field.isRequired !== 'boolean' ||
        !Array.isArray(field.options)
      ) {
        throw invalidAiDraft();
      }
      const { existingKey, ...suggestion } = field;
      if (
        existingKey !== null &&
        (typeof existingKey !== 'string' || !existingKeys.has(existingKey))
      ) {
        throw invalidAiDraft();
      }
      return {
        ...suggestion,
        key: existingKey ?? 'field_' + randomUUID().replaceAll('-', ''),
      };
    });
    const draft = plainToInstance(AiFormDraftDto, {
      name,
      fields: draftFields,
    });
    if (
      validateSync(draft, { whitelist: true, forbidNonWhitelisted: true })
        .length
    ) {
      throw invalidAiDraft();
    }
    try {
      assertValidFields(draft.fields);
    } catch {
      throw invalidAiDraft();
    }
    if (
      draft.fields.some((field) =>
        [field.label, ...(field.options ?? [])].some(requestsCredential),
      )
    ) {
      return blocked;
    }
    const profile = requesterFields(draft.fields);
    const filtered = draft.fields.filter(
      (field) => existingKeys.has(field.key) || !profile.has(field.key),
    );
    if (filtered.length !== draft.fields.length && filtered.length === 0) {
      return {
        status: 'needs_clarification',
        message:
          'Apro đã có thông tin người gửi. Mẫu này cần thêm thông tin nghiệp vụ nào?',
      } as const;
    }
    draft.fields = filtered;
    return { status: 'draft', draft, notes } as const;
  }
}
