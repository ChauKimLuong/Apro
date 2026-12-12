import type { Definition } from '../types';
import { isRecord } from '@/lib/editor-drafts';

export type WorkflowDraft = { definition: Definition; revision: number; note: string };

export function isWorkflowDraft(value: unknown): value is WorkflowDraft {
  return isRecord(value) && Number.isInteger(value.revision) && typeof value.note === 'string' &&
    isRecord(value.definition) && typeof value.definition.schemaVersion === 'number' &&
    Array.isArray(value.definition.steps) && value.definition.steps.length <= 30 &&
    value.definition.steps.every((step) => isRecord(step) && typeof step.id === 'string' &&
      typeof step.name === 'string' && typeof step.mode === 'string' &&
      Array.isArray(step.assignees) && step.assignees.every((assignee) =>
        isRecord(assignee) && typeof assignee.type === 'string') &&
      (step.when === undefined || (isRecord(step.when) && typeof step.when.mode === 'string' &&
        Array.isArray(step.when.conditions) && step.when.conditions.every((condition) =>
          isRecord(condition) && typeof condition.field === 'string' && typeof condition.operator === 'string'))));
}
