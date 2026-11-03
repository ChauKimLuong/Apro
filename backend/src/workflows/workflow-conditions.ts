import type { FieldType } from '../generated/prisma/client';

export const conditionOperators = [
  'EQ',
  'NE',
  'GT',
  'GTE',
  'LT',
  'LTE',
  'IN',
] as const;
type ConditionOperator = (typeof conditionOperators)[number];
type Scalar = string | number | boolean;
type ConditionField = { key: string; type: FieldType; options: string[] };
type WorkflowCondition = {
  fieldKey: string;
  operator: ConditionOperator;
  value: Scalar | Scalar[];
};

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

function readCondition(
  input: unknown,
  fields: Map<string, ConditionField>,
): WorkflowCondition | undefined {
  if (typeof input !== 'object' || input === null || Array.isArray(input))
    return;
  const { fieldKey, operator, value } = input as Record<string, unknown>;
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
      if (
        (field.type === 'NUMBER' || field.type === 'DATE') &&
        validScalar(value, field)
      ) {
        return { fieldKey, operator, value };
      }
      break;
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
