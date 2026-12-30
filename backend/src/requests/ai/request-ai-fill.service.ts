import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  GeminiStructuredClient,
  invalidAiResponse,
} from '../../common/ai/gemini-structured.client';
import { isFormDate } from '../../common/forms/form-date-ranges';
import {
  formDateRanges,
  readLeaveDaysConfig,
} from '../../common/forms/leave-days';
import { RequestAiFillDto } from './request-ai-fill.dto';
import {
  requestAiFillInstructions,
  requestAiFillSchema,
} from './request-ai-fill.prompt';
import { requesterFields } from '../../common/forms/requester-fields';
import { validateDraftValues } from '../request-draft-values';
import { RequestsRepository } from '../requests.repository';

const timeZone = 'Asia/Ho_Chi_Minh';
const localCalendar = new Intl.DateTimeFormat('en', {
  timeZone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function hasValue(value: unknown) {
  return (
    value !== undefined &&
    value !== null &&
    (typeof value !== 'string' || !!value.trim())
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function dateAfter(base: string, amount: number, unit: string) {
  const date = new Date(base + 'T00:00:00Z');
  if (unit === 'months') {
    const day = date.getUTCDate();
    date.setUTCMonth(date.getUTCMonth() + amount, 1);
    const lastDay = new Date(date);
    lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
    date.setUTCDate(Math.min(day, lastDay.getUTCDate()));
  } else {
    date.setUTCDate(date.getUTCDate() + amount * (unit === 'weeks' ? 7 : 1));
  }
  if (Number.isFinite(date.getTime()) && date.getUTCFullYear() <= 9999) {
    return date.toISOString().slice(0, 10);
  }
}

@Injectable()
export class RequestAiFillService {
  constructor(
    private readonly requests: RequestsRepository,
    private readonly gemini: GeminiStructuredClient,
  ) {}

  async suggest(input: RequestAiFillDto, userId: string, assignmentId: string) {
    const template = await this.requests.findAiFillTemplate(
      input,
      userId,
      assignmentId,
    );
    if (template.kind === 'forbidden') {
      throw new ForbiddenException({
        code: 'REQUEST_CREATE_FORBIDDEN',
        message: 'Bạn không có quyền tạo yêu cầu trong phân công này.',
      });
    }
    if (template.kind === 'version_changed') {
      throw new ConflictException({
        code: 'REQUEST_TEMPLATE_VERSION_CHANGED',
        message: 'Mẫu đã thay đổi. Hãy mở lại mẫu trước khi điền bằng AI.',
      });
    }
    if (template.kind !== 'found') {
      throw new NotFoundException({
        code: 'REQUEST_AI_TEMPLATE_UNAVAILABLE',
        message: 'Không tìm thấy mẫu hoặc bản nháp đang được phép chỉnh sửa.',
      });
    }

    const { name, fields, leaveDaysConfig } = template.revision;
    const leave = readLeaveDaysConfig(leaveDaysConfig);
    const supplied = Object.fromEntries(
      Object.entries(input.values ?? {}).filter(([, value]) => hasValue(value)),
    );
    const current = validateDraftValues(fields, supplied, leave);
    if (current.errors.length) {
      throw new BadRequestException({
        code: 'REQUEST_AI_INVALID_VALUES',
        message:
          'Hãy sửa các ô đang có giá trị không hợp lệ trước khi điền bằng AI.',
        errors: current.errors,
      });
    }
    const profile = requesterFields(fields);
    const isProfileField = ({ key }: { key: string }) =>
      profile.has(key) || key === 'requester' || key === 'requester_email';
    const missing = (values: Record<string, unknown>) =>
      fields
        .filter(
          (field) =>
            field.isRequired &&
            !isProfileField(field) &&
            !Object.hasOwn(values, field.key),
        )
        .map(({ key }) => key);
    const editableFields = fields
      .filter(
        (field) =>
          !Object.hasOwn(current.values, field.key) && !isProfileField(field),
      )
      .map(({ key, label, type, isRequired, options }) => ({
        key,
        label,
        type,
        isRequired,
        options,
      }));
    if (!editableFields.length) {
      return {
        status: 'no_editable_fields',
        message: 'Mẫu này chưa có ô trống để AI điền.',
        suggestions: {},
        missingRequired: missing(current.values),
      } as const;
    }

    const { year, month, day } = Object.fromEntries(
      localCalendar
        .formatToParts(Date.now())
        .map(({ type, value }) => [type, value]),
    );
    const today = `${year}-${month}-${day}`;
    const filledDates = fields.filter(
      ({ key, type }) => type === 'DATE' && Object.hasOwn(current.values, key),
    );
    const output = await this.gemini.generate(
      { user: userId, assignment: assignmentId, feature: 'fill' },
      {
        formName: name,
        editableFields,
        dateContext: {
          today,
          timeZone,
          ...(filledDates.length &&
          editableFields.some(({ type }) => type === 'DATE')
            ? {
                filledFields: filledDates.map(({ key, label }) => ({
                  key,
                  label,
                })),
              }
            : {}),
        },
        message: input.message,
      },
      requestAiFillInstructions,
      requestAiFillSchema,
      2048,
    );
    if (!isRecord(output)) throw invalidAiResponse();
    if (
      output.status === 'needs_clarification' ||
      output.status === 'out_of_scope' ||
      output.status === 'blocked'
    ) {
      const messages = {
        needs_clarification:
          'Hãy mô tả cụ thể thông tin bạn muốn điền vào đơn.',
        out_of_scope: 'AI chỉ hỗ trợ điền thông tin vào mẫu đơn đang mở.',
        blocked: 'Nội dung này không phù hợp để điền đơn bằng AI.',
      };
      return {
        status: output.status,
        message: messages[output.status],
        suggestions: {},
        missingRequired: missing(current.values),
      };
    }
    if (output.status !== 'draft' || !Array.isArray(output.suggestions))
      throw invalidAiResponse();

    const editableByKey = new Map(
      editableFields.map((field) => [field.key, field]),
    );
    const candidates = new Map<string, unknown>();
    const offsets = new Map<
      string,
      { fromFieldKey: string; amount: number; unit: string }
    >();
    const nextDueDates = new Map<string, string>();
    const assumedDateParts = new Map<
      string,
      { month: boolean; year: boolean }
    >();
    const collectDate = (
      fieldKey: string,
      field: { label: string },
      localDate: RegExpExecArray,
    ) => {
      // Accept DD, DD/MM, DD/MM/YYYY and DD/YYYY from the model.
      const [, dateDay, dateMonth, fullDateYear, yearWithoutMonth] = localDate;
      const dateYear = fullDateYear ?? yearWithoutMonth;
      const monthDay = `${dateMonth?.padStart(2, '0') ?? month}-${dateDay.padStart(2, '0')}`;
      const date = `${dateYear ?? year}-${monthDay}`;
      if (
        dateMonth &&
        !dateYear &&
        date < today &&
        isFormDate(date) &&
        /^ngay du (kien )?sinh$/.test(
          field.label
            .trim()
            .toLowerCase()
            .normalize('NFD')
            .replace(/\p{M}/gu, ''),
        )
      ) {
        const nextYear = String(Number(year) + 1);
        candidates.set(fieldKey, `${nextYear}-${monthDay}`);
        nextDueDates.set(fieldKey, nextYear);
      } else {
        candidates.set(fieldKey, date);
        assumedDateParts.set(fieldKey, {
          month: !dateMonth,
          year: !dateYear,
        });
      }
    };
    const collectProposal = (proposal: unknown) => {
      if (!isRecord(proposal) || typeof proposal.fieldKey !== 'string')
        throw invalidAiResponse();
      const { fieldKey, value } = proposal;
      const field = editableByKey.get(fieldKey);
      if (!field || !hasValue(value)) return;
      if (candidates.has(fieldKey) || offsets.has(fieldKey))
        throw invalidAiResponse();
      if (field.type === 'DATE' && isRecord(value)) {
        const { fromFieldKey, amount, unit } = value;
        if (
          typeof fromFieldKey === 'string' &&
          fromFieldKey !== fieldKey &&
          typeof amount === 'number' &&
          Number.isSafeInteger(amount) &&
          amount > 0 &&
          (unit === 'days' || unit === 'weeks' || unit === 'months')
        ) {
          offsets.set(fieldKey, { fromFieldKey, amount, unit });
        }
        return;
      }
      const localDate =
        field.type === 'DATE' && typeof value === 'string'
          ? /^(\d{1,2})(?:\s*\/\s*(?:(\d{1,2})(?:\s*\/\s*(\d{4}))?|(\d{4})))?$/.exec(
              value.trim(),
            )
          : null;
      if (localDate) collectDate(fieldKey, field, localDate);
      else candidates.set(fieldKey, value);
    };
    for (const proposal of output.suggestions as unknown[])
      collectProposal(proposal);
    const validateCandidates = () => {
      for (const [key, { fromFieldKey, amount, unit }] of offsets) {
        if (
          offsets.has(fromFieldKey) ||
          !fields.some(
            (field) => field.key === fromFieldKey && field.type === 'DATE',
          )
        ) {
          continue;
        }
        const base =
          candidates.get(fromFieldKey) ?? current.values[fromFieldKey];
        if (!isFormDate(base)) continue;
        const computed = dateAfter(base, amount, unit);
        if (computed) candidates.set(key, computed);
      }
      const checked = validateDraftValues(
        fields,
        { ...current.values, ...Object.fromEntries(candidates) },
        leave,
      );
      const invalid = new Set(checked.errors.map(({ field }) => field));
      for (const { startKey, endKey } of formDateRanges(fields, leave)) {
        if (
          Object.hasOwn(checked.values, endKey) &&
          invalid.has(`values.${endKey}`)
        ) {
          invalid.add(`values.${startKey}`);
        }
      }
      for (const [key, { fromFieldKey }] of offsets) {
        if (invalid.has(`values.${fromFieldKey}`)) invalid.add(`values.${key}`);
      }
      const suggestions = Object.fromEntries(
        [...candidates.keys()]
          .filter(
            (key) =>
              Object.hasOwn(checked.values, key) &&
              !invalid.has(`values.${key}`),
          )
          .map((key) => [key, checked.values[key]]),
      );
      return suggestions;
    };
    const suggestions = validateCandidates();
    const describeSuggestions = () => {
      const dateAssumptions = [...assumedDateParts].flatMap(([key, parts]) =>
        Object.hasOwn(suggestions, key) ? [parts] : [],
      );
      const defaults: string[] = [];
      if (dateAssumptions.some((parts) => parts.month)) {
        defaults.push(`tháng ${Number(month)} cho ngày chưa ghi tháng`);
      }
      if (dateAssumptions.some((parts) => parts.year)) {
        defaults.push(`năm ${year} cho ngày chưa ghi năm`);
      }
      const notes: string[] = [];
      if (defaults.length) notes.push(`Apro dùng ${defaults.join(' và ')}.`);
      for (const [key, nextYear] of nextDueDates) {
        if (Object.hasOwn(suggestions, key)) {
          notes.push(
            `Apro dùng năm ${nextYear} cho ngày dự sinh vì ngày/tháng này đã qua trong năm ${year}.`,
          );
        }
      }
      if ([...offsets.keys()].some((key) => Object.hasOwn(suggestions, key))) {
        notes.push('Apro tính ngày theo mốc và thời lượng bạn đã nêu.');
      }
      let message: string | null = notes.length
        ? `${notes.join(' ')} Hãy kiểm tra trước khi áp dụng.`
        : null;
      if (!Object.keys(suggestions).length) {
        message = 'AI chưa đề xuất được giá trị hợp lệ. Hãy mô tả cụ thể hơn.';
      }
      return message;
    };
    const message = describeSuggestions();
    return {
      status: 'draft',
      message,
      suggestions,
      missingRequired: missing({ ...current.values, ...suggestions }),
    } as const;
  }
}
