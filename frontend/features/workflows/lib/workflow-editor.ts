import type { Field } from '@/features/forms/types';
import type { Step } from '../types';

export const selectorLabels: Record<string, string> = {
  DIRECT_MANAGER: 'Quản lý trực tiếp',
  MANAGER_LEVEL: 'Cấp quản lý thứ N',
  POSITION: 'Chức danh',
  ASSIGNMENT: 'Nhân sự cụ thể',
  ROLE: 'Nhóm vai trò',
};
export const operatorLabels: Record<string, string> = {
  EQ: 'Bằng',
  NE: 'Khác',
  GT: 'Lớn hơn',
  GTE: 'Lớn hơn hoặc bằng (≥)',
  LT: 'Nhỏ hơn',
  LTE: 'Nhỏ hơn hoặc bằng (≤)',
  IN: 'Thuộc danh sách',
  IS_EMPTY: 'Chưa điền',
  IS_NOT_EMPTY: 'Đã điền',
};
export function ops(f?: Field) {
  return [
    ...(f?.type === 'CHECKBOX'
      ? ['EQ']
      : ['NUMBER', 'DATE'].includes(f?.type || '')
        ? ['EQ', 'NE', 'GT', 'GTE', 'LT', 'LTE']
        : ['EQ', 'NE', 'IN']),

  ];
}
export function initialValue(f?: Field) {
  return f?.type === 'NUMBER'
    ? 0
    : f?.type === 'CHECKBOX'
      ? true
      : f?.type === 'SELECT'
        ? f.options[0] || ''
        : '';
}
export const freshStep = (): Step => ({
  id: 'step-' + crypto.randomUUID(),
  name: 'Bước phê duyệt mới',
  mode: 'ALL',
  assignees: [{ type: 'DIRECT_MANAGER' }],
});
