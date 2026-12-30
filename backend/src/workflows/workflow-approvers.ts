import { isUUID } from 'class-validator';

export const approverRuleTypes = [
  'DIRECT_MANAGER',
  'ASSIGNMENT',
  'MANAGER_LEVEL',
  'POSITION',
  'ROLE',
] as const;

export type ApproverRule =
  | { type: 'DIRECT_MANAGER'; fallbackAssignmentId?: string }
  | { type: 'ASSIGNMENT'; assignmentId: string }
  | { type: 'MANAGER_LEVEL'; level: number }
  | { type: 'POSITION'; positionId: string }
  | { type: 'ROLE'; roleId: string };

function isRuleObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function validId(value: unknown): value is string {
  return typeof value === 'string' && isUUID(value, '4');
}
function validManagerLevel(level: unknown): level is number {
  return typeof level === 'number' && Number.isSafeInteger(level) && level >= 1;
}
function readRule(input: unknown): ApproverRule | undefined {
  if (!isRuleObject(input)) return;
  const {
    type,
    fallbackAssignmentId,
    assignmentId,
    level,
    positionId,
    roleId,
  } = input;
  const fields = Object.entries(input).filter(
    ([key, value]) => key !== 'type' && value !== undefined,
  );

  if (type === 'DIRECT_MANAGER' && fields.length === 0) return { type };
  if (fields.length !== 1) return;
  if (type === 'DIRECT_MANAGER' && validId(fallbackAssignmentId))
    return { type, fallbackAssignmentId: fallbackAssignmentId.toLowerCase() };

  switch (type) {
    case 'ASSIGNMENT':
      if (validId(assignmentId))
        return { type, assignmentId: assignmentId.toLowerCase() };
      break;
    case 'MANAGER_LEVEL':
      if (validManagerLevel(level)) return { type, level };
      break;
    case 'POSITION':
      if (validId(positionId))
        return { type, positionId: positionId.toLowerCase() };
      break;
    case 'ROLE':
      if (validId(roleId)) return { type, roleId: roleId.toLowerCase() };
      break;
  }
}

export function readApproverRules(input: unknown) {
  if (!Array.isArray(input) || input.length === 0)
    return { kind: 'invalid' } as const;
  const rules: ApproverRule[] = [];
  const seen = new Set<string>();
  for (const value of input) {
    const rule = readRule(value);
    if (!rule) return { kind: 'invalid' } as const;
    const key =
      rule.type === 'DIRECT_MANAGER' ? rule.type : JSON.stringify(rule);
    if (seen.has(key)) return { kind: 'duplicate' } as const;
    seen.add(key);
    rules.push(rule);
  }
  return { kind: 'valid', rules } as const;
}
