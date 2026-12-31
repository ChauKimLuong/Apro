import { leaveDaysKey, readLeaveDaysConfig } from '../common/forms/leave-days';
import type { FieldType } from '../generated/prisma/client';

export const conditionOperators = [
  'EQ',
  'NE',
  'GT',
  'GTE',
  'LT',
  'LTE',
  'IN',
  'BETWEEN',
] as const;
type ConditionOperator = (typeof conditionOperators)[number];
type Scalar = string | number | boolean;
type ConditionField = { key: string; type: FieldType; options: string[] };
type WorkflowCondition = {
  fieldKey: string;
  operator: ConditionOperator;
  value: Scalar | Scalar[];
};

export function workflowConditionFields(revision: {
  fields: ConditionField[];
  leaveDaysConfig: unknown;
}): ConditionField[] {
  return readLeaveDaysConfig(revision.leaveDaysConfig)
    ? [...revision.fields, { key: leaveDaysKey, type: 'NUMBER', options: [] }]
    : revision.fields;
}

function validScalar(value: unknown, field: ConditionField): value is Scalar {
  switch (field.type) {
    case 'NUMBER':
      return typeof value === 'number' && Number.isFinite(value);
    case 'CHECKBOX':
      return typeof value === 'boolean';
    case 'SELECT':
      return typeof value === 'string' && field.options.includes(value);
    case 'DATE': {
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
        return false;
      const date = new Date(value + 'T00:00:00.000Z');
      return (
        Number.isFinite(date.getTime()) &&
        date.toISOString().slice(0, 10) === value
      );
    }
    case 'TEXT':
    case 'TEXTAREA':
      return typeof value === 'string' && value.trim().length > 0;
  }
}

function isConditionObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function numericRange(
  field: ConditionField,
  value: unknown,
): [number, number] | undefined {
  if (field.type !== 'NUMBER' || !Array.isArray(value) || value.length !== 2)
    return;
  const [min, max] = value as unknown[];
  if (
    typeof min === 'number' &&
    Number.isFinite(min) &&
    typeof max === 'number' &&
    Number.isFinite(max) &&
    min <= max
  ) {
    return [min, max];
  }
}
function supportsOrdering(field: ConditionField) {
  return field.type === 'NUMBER' || field.type === 'DATE';
}
function readCondition(
  input: unknown,
  fields: Map<string, ConditionField>,
): WorkflowCondition | undefined {
  if (!isConditionObject(input)) return;
  const { fieldKey, operator, value } = input;
  if (typeof fieldKey !== 'string') return;
  const field = fields.get(fieldKey);
  if (!field) return;

  switch (operator) {
    case 'EQ':
    case 'NE':
      if (validScalar(value, field)) return { fieldKey, operator, value };
      break;
    case 'GT':
    case 'GTE':
    case 'LT':
    case 'LTE':
      if (supportsOrdering(field) && validScalar(value, field)) {
        return { fieldKey, operator, value };
      }
      break;
    case 'BETWEEN': {
      const range = numericRange(field, value);
      if (range) return { fieldKey, operator, value: range };
      break;
    }
    case 'IN':
      if (
        field.type !== 'CHECKBOX' &&
        Array.isArray(value) &&
        value.length > 0 &&
        value.every((item: unknown) => validScalar(item, field))
      ) {
        return { fieldKey, operator, value };
      }
      break;
  }
}

export function readWorkflowConditions(
  inputs: unknown,
  fields: ConditionField[],
) {
  if (!Array.isArray(inputs) || inputs.length === 0)
    return { kind: 'invalid', index: 0 } as const;
  const byKey = new Map(fields.map((field) => [field.key, field]));
  const conditions: WorkflowCondition[] = [];
  for (const [index, input] of inputs.entries()) {
    const condition = readCondition(input, byKey);
    if (!condition) return { kind: 'invalid', index } as const;
    conditions.push(condition);
  }
  return { kind: 'valid', conditions } as const;
}

function stringOrder(actual: string, value: string) {
  return actual === value ? 0 : actual < value ? -1 : 1;
}
function matchesCondition(
  actual: Scalar,
  { operator, value }: WorkflowCondition,
) {
  switch (operator) {
    case 'EQ':
      return actual === value;
    case 'NE':
      return actual !== value;
    case 'IN':
      return Array.isArray(value) && value.includes(actual);
    case 'BETWEEN': {
      if (!Array.isArray(value) || typeof actual !== 'number') return false;
      const [min, max] = value;
      return (
        typeof min === 'number' &&
        typeof max === 'number' &&
        min <= actual &&
        actual <= max
      );
    }
  }

  let order: number;
  if (typeof actual === 'number' && typeof value === 'number') {
    order = actual - value;
  } else if (typeof actual === 'string' && typeof value === 'string') {
    order = stringOrder(actual, value);
  } else {
    return false;
  }

  switch (operator) {
    case 'GT':
      return order > 0;
    case 'GTE':
      return order >= 0;
    case 'LT':
      return order < 0;
    case 'LTE':
      return order <= 0;
  }
}

export function evaluateWorkflowConditions(
  inputs: unknown,
  mode: 'ALL' | 'ANY',
  fields: ConditionField[],
  values: Record<string, unknown>,
) {
  if (inputs === null) return { kind: 'evaluated', matched: null } as const;

  const parsed = readWorkflowConditions(inputs, fields);
  if (parsed.kind === 'invalid') return parsed;

  const missingComputed = parsed.conditions.findIndex(
    ({ fieldKey }) =>
      fieldKey === leaveDaysKey &&
      (!Number.isSafeInteger(values[leaveDaysKey]) ||
        Number(values[leaveDaysKey]) < 0),
  );
  if (missingComputed >= 0)
    return { kind: 'invalid', index: missingComputed } as const;

  const matches = (condition: WorkflowCondition) => {
    const field = fields.find(({ key }) => key === condition.fieldKey);
    if (!field || !Object.hasOwn(values, field.key)) return false;
    const actual = values[field.key];
    return validScalar(actual, field) && matchesCondition(actual, condition);
  };
  const matched =
    mode === 'ALL'
      ? parsed.conditions.every(matches)
      : parsed.conditions.some(matches);
  return { kind: 'evaluated', matched } as const;
}
