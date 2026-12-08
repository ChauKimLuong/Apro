const {
  seedPermissionCatalog,
  seedRolePermissions,
} = require('./seed-permissions.cjs');

const defaultRoles = {
  SYSTEM_ADMIN: {
    name: 'Quản trị hệ thống',
    description:
      'Quản lý nhân sự, tổ chức, vai trò, biểu mẫu, quy trình và nhật ký.',
    permissions: [
      'USER_VIEW',
      'USER_CREATE',
      'USER_UPDATE',
      'ORGANIZATION_VIEW',
      'ORGANIZATION_MANAGE',
      'ROLE_ASSIGN',
      'FORM_VIEW',
      'FORM_CREATE',
      'FORM_UPDATE',
      'FORM_REVIEW',
      'FORM_MANAGE',
      'WORKFLOW_VIEW',
      'WORKFLOW_UPDATE',
      'WORKFLOW_MANAGE',
      'AUDIT_LOG_VIEW',
    ],
  },
  REQUESTER: {
    name: 'Người lập đơn',
    description: 'Tạo, xem, gửi và hủy đơn của phân công đang thao tác.',
    permissions: [
      'REQUEST_VIEW',
      'REQUEST_CREATE',
      'REQUEST_SUBMIT',
      'REQUEST_CANCEL',
    ],
  },
  REQUEST_APPROVER: {
    name: 'Người duyệt đơn',
    description: 'Duyệt, từ chối hoặc yêu cầu bổ sung trên nhiệm vụ được giao.',
    permissions: ['REQUEST_APPROVE', 'REQUEST_REJECT'],
  },
  HR_OPERATOR: {
    name: 'Quản lý nhân sự',
    description:
      'Xem hồ sơ, cấp tài khoản và cập nhật nhân sự trong phạm vi được giao.',
    permissions: [
      'ORGANIZATION_VIEW',
      'USER_VIEW',
      'USER_CREATE',
      'USER_UPDATE',
    ],
  },
  ORGANIZATION_MANAGER: {
    name: 'Quản lý cơ cấu tổ chức',
    description: 'Quản lý đơn vị và chức danh trong phạm vi được giao.',
    permissions: ['ORGANIZATION_VIEW', 'ORGANIZATION_MANAGE'],
  },
  FORM_REVIEWER: {
    name: 'Người kiểm duyệt mẫu biểu',
    description: 'Kiểm duyệt và xuất bản mẫu trong phạm vi được giao.',
    permissions: ['FORM_VIEW', 'FORM_REVIEW'],
  },
  FORM_WORKFLOW_MANAGER: {
    name: 'Quản lý biểu mẫu và quy trình',
    description:
      'Soạn thảo mẫu, quản lý phiên bản và cấu hình quy trình duyệt.',
    permissions: [
      'FORM_VIEW',
      'FORM_CREATE',
      'FORM_UPDATE',
      'FORM_MANAGE',
      'WORKFLOW_VIEW',
      'WORKFLOW_UPDATE',
      'WORKFLOW_MANAGE',
    ],
  },
  AUDIT_VIEWER: {
    name: 'Người xem nhật ký',
    description: 'Tra cứu nhật ký xử lý đơn trong phạm vi được giao.',
    permissions: ['AUDIT_LOG_VIEW'],
  },
};

async function seedDefaultRole(tx, code) {
  const { name, description, permissions } = defaultRoles[code];
  const role = await tx.systemRole.upsert({
    where: { code },
    update: { description },
    create: { code, name, description },
  });
  await seedRolePermissions(tx, role.id, permissions);
  return role;
}

async function seedDefaultRoleCatalog(tx) {
  await seedPermissionCatalog(tx);
  const roles = {};
  for (const code of Object.keys(defaultRoles)) {
    roles[code] = await seedDefaultRole(tx, code);
  }
  return roles;
}

module.exports = { seedDefaultRole, seedDefaultRoleCatalog };
