import type { SystemRolePermission } from './api';

const groups = [
  { prefix: 'USER_', name: 'Nhân sự' },
  { prefix: 'ORGANIZATION_', name: 'Tổ chức' },
  { prefix: 'ROLE_', name: 'Vai trò' },
  { prefix: 'FORM_', name: 'Biểu mẫu' },
  { prefix: 'WORKFLOW_', name: 'Quy trình' },
  { prefix: 'REQUEST_', name: 'Đơn và phê duyệt' },
  { prefix: 'AUDIT_', name: 'Nhật ký' },
];

export function groupPermissions<T extends SystemRolePermission>(permissions: T[]) {
  const known = groups.map((group) => ({
    ...group,
    permissions: permissions.filter(({ code }) => code.startsWith(group.prefix)),
  }));
  const other = permissions.filter(({ code }) => !groups.some(({ prefix }) => code.startsWith(prefix)));
  return [...known, { prefix: '', name: 'Khác', permissions: other }]
    .filter(({ permissions }) => permissions.length > 0);
}

export const permissionNotes: Record<string, string> = {
  FORM_VIEW: 'Danh mục mẫu đang áp dụng được xác định theo phân công hiện tại.',
  REQUEST_VIEW: 'Quyền xem đơn cá nhân vẫn kiểm tra phân công sở hữu đơn.',
  REQUEST_REJECT: 'Bao gồm thao tác yêu cầu bổ sung trên nhiệm vụ được giao.',
};
