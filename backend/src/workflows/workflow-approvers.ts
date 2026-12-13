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

function readRule(input: unknown): ApproverRule | undefined {
  if (typeof input !== 'object' || input === null || Array.isArray(input))
    return;
  const {
    type,
    fallbackAssignmentId,
    assignmentId,
    level,
    positionId,
    roleId,
  } = input as Record<string, unknown>;
  const fields = Object.entries(input).filter(
    ([key, value]) => key !== 'type' && value !== undefined,
  );

  if (type === 'DIRECT_MANAGER' && fields.length === 0) return { type };
  if (fields.length !== 1) return;
  if (
    type === 'DIRECT_MANAGER' &&
    typeof fallbackAssignmentId === 'string' &&
    isUUID(fallbackAssignmentId, '4')
  )
    return { type, fallbackAssignmentId: fallbackAssignmentId.toLowerCase() };

  switch (type) {
    case 'ASSIGNMENT':
      if (typeof assignmentId === 'string' && isUUID(assignmentId, '4'))
        return { type, assignmentId: assignmentId.toLowerCase() };
      break;
    case 'MANAGER_LEVEL':
      if (
        typeof level === 'number' &&
        Number.isSafeInteger(level) &&
        level >= 1
      )
        return { type, level };
      break;
    case 'POSITION':
      if (typeof positionId === 'string' && isUUID(positionId, '4'))
        return { type, positionId: positionId.toLowerCase() };
      break;
    case 'ROLE':
      if (typeof roleId === 'string' && isUUID(roleId, '4'))
        return { type, roleId: roleId.toLowerCase() };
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
