import type { Assignment } from '@/features/auth/types';

export function assignmentLabel(assignment: Pick<Assignment, 'type' | 'isPrimary'>) {
  if (assignment.isPrimary) return 'Phân công chính';
  if (assignment.type === 'CONCURRENT') return 'Kiêm nhiệm';
  if (assignment.type === 'TEMPORARY') return 'Tạm quyền';
  return '';
}
