import type { Field } from '../types';
import type { PrintConfig } from '@/features/documents/types';
import { isRecord } from '@/lib/editor-drafts';

export type FormStudioDraft = {
  name: string;
  code: string;
  description: string;
  fields: Field[];
  printConfig: PrintConfig;
  version: number | null;
  approverType: string;
  targetPositionId: string;
};

export function isFormStudioDraft(value: unknown): value is FormStudioDraft {
  return isRecord(value) &&
    typeof value.name === 'string' && typeof value.code === 'string' &&
    typeof value.description === 'string' && isPrintConfig(value.printConfig) &&
    (value.version === null || Number.isInteger(value.version)) &&
    ['DIRECT_MANAGER', 'POSITION'].includes(String(value.approverType)) &&
    typeof value.targetPositionId === 'string' && Array.isArray(value.fields) &&
    value.fields.every((field) => isRecord(field) && typeof field.key === 'string' &&
      typeof field.label === 'string' && typeof field.type === 'string' &&
      typeof field.is_required === 'boolean' && typeof field.full_width === 'boolean' &&
      Array.isArray(field.options) && field.options.every((option) => typeof option === 'string') &&
      (field.columns === undefined || (Array.isArray(field.columns) &&
        field.columns.every((column) => isRecord(column) && typeof column.key === 'string' &&
          typeof column.label === 'string' && ['TEXT', 'NUMBER', 'DATE'].includes(String(column.type))))));
}

function isPrintConfig(value: unknown): value is PrintConfig {
  return isRecord(value) && value.version === 1 &&
    ['business', 'formal', 'delivery'].includes(String(value.layout)) &&
    ['navy', 'terracotta', 'slate'].includes(String(value.accent)) &&
    ['none', 'band', 'geometric', 'frame'].includes(String(value.decoration)) &&
    ['standard', 'compact'].includes(String(value.density)) &&
    typeof value.economy === 'boolean' &&
    ['organization', 'contact', 'recipient', 'introduction', 'footer'].every((key) => typeof value[key] === 'string') &&
    Array.isArray(value.signatures) && value.signatures.every((signature) => typeof signature === 'string');
}
