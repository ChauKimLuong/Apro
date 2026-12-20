import {
  isFormDate,
  validateFormDateRanges,
} from '../common/forms/form-date-ranges';
import {
  formDateRanges,
  type LeaveDaysConfig,
} from '../common/forms/leave-days';
import type { FormField } from '../generated/prisma/client';

type DraftField = Pick<FormField, 'key' | 'label' | 'type' | 'options'> &
  Partial<Pick<FormField, 'min' | 'max'>>;
type DraftValue = string | number | boolean;

function isValidValue(field: DraftField, value: unknown): value is DraftValue {
  switch (field.type) {
    case 'TEXT':
    case 'TEXTAREA':
      return typeof value === 'string';
    case 'NUMBER':
      return typeof value === 'number' && Number.isFinite(value);
    case 'CHECKBOX':
      return typeof value === 'boolean';
    case 'DATE':
      return isFormDate(value);
    case 'SELECT':
      return typeof value === 'string' && field.options.includes(value);
  }
}

export function validateDraftValues(
  fields: DraftField[],
  input: Record<string, unknown>,
  leaveDaysConfig?: LeaveDaysConfig,
) {
  const fieldsByKey = new Map(fields.map((field) => [field.key, field]));
  const entries: Array<[string, DraftValue]> = [];
  const errors: Array<{ field: string; message: string }> = [];

  for (const [key, value] of Object.entries(input)) {
    const field = fieldsByKey.get(key);
    if (!field) {
      errors.push({
        field: `values.${key}`,
        message: 'Trường này không có trong mẫu của đơn.',
      });
    } else if (!isValidValue(field, value)) {
      errors.push({
        field: `values.${key}`,
        message: `Giá trị của trường “${field.label}” không hợp lệ.`,
      });
    } else if (
      field.type === 'NUMBER' &&
      typeof value === 'number' &&
      ((field.min != null && value < field.min) ||
        (field.max != null && value > field.max))
    ) {
      const limit =
        field.min != null && value < field.min
          ? `lớn hơn hoặc bằng ${field.min}`
          : `nhỏ hơn hoặc bằng ${field.max}`;
      errors.push({
        field: `values.${key}`,
        message: `Giá trị của trường “${field.label}” phải ${limit}.`,
      });
    } else {
      entries.push([key, value]);
    }
  }

  const values = Object.fromEntries(entries);
  errors.push(
    ...validateFormDateRanges(
      fields,
      values,
      leaveDaysConfig ? formDateRanges(fields, leaveDaysConfig) : undefined,
    ),
  );
  return { values, errors };
}

export function validateSubmissionValues(
  fields: Array<DraftField & { isRequired: boolean }>,
  input: Record<string, unknown>,
  leaveDaysConfig?: LeaveDaysConfig,
) {
  const { values, errors } = validateDraftValues(
    fields,
    input,
    leaveDaysConfig,
  );
  const invalidFields = new Set(errors.map(({ field }) => field));

  for (const { key, label, isRequired } of fields) {
    const path = `values.${key}`;
    if (!isRequired || invalidFields.has(path)) continue;

    const value = Object.hasOwn(values, key) ? values[key] : undefined;
    if (
      value === undefined ||
      (typeof value === 'string' && value.trim() === '')
    ) {
      errors.push({ field: path, message: `Vui lòng điền “${label}”.` });
    }
  }

  return { values, errors };
}
