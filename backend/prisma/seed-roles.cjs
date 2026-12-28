const {
  permissionCatalog,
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
      'METRICS_VIEW',
      'AI_MANAGE',
      'FORM_STATS_VIEW',
      'REQUEST_LOOKUP',
      'SLA_OPERATE',
    ],
  },
  REQUESTER: {
    name: 'Người tạo đơn',
    description: 'Tạo, xem, gửi và hủy đơn của phân công đang thao tác.',
    permissions: [
      'REQUEST_VIEW',
      'REQUEST_CREATE',
      'REQUEST_SUBMIT',
      'REQUEST_CANCEL',
    ],
  },
  REQUEST_APPROVER: {
    name: 'Người phê duyệt đơn',
    description: 'Duyệt, từ chối hoặc yêu cầu bổ sung trên nhiệm vụ được giao.',
    permissions: ['REQUEST_APPROVE', 'REQUEST_REJECT', 'TASK_DELEGATE'],
  },
  HR_OPERATOR: {
    name: 'Chuyên viên nhân sự',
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
    name: 'Người thẩm định mẫu đơn',
    description: 'Kiểm duyệt và xuất bản mẫu trong phạm vi được giao.',
    permissions: ['FORM_VIEW', 'FORM_REVIEW'],
  },
  FORM_WORKFLOW_MANAGER: {
    name: 'Quản lý mẫu đơn và quy trình',
    description:
      'Soạn thảo mẫu, quản lý phiên bản và cấu hình quy trình duyệt.',
    permissions: [
      'ORGANIZATION_VIEW',
      'FORM_VIEW',
      'FORM_CREATE',
      'FORM_UPDATE',
      'FORM_MANAGE',
      'WORKFLOW_VIEW',
      'WORKFLOW_UPDATE',
      'WORKFLOW_MANAGE',
    ],
  },
  FORM_DESIGNER: {
    name: 'Người thiết kế mẫu đơn',
    description: 'Tạo, chỉnh sửa và gửi mẫu đơn để thẩm định.',
    permissions: ['FORM_VIEW', 'FORM_CREATE', 'FORM_UPDATE'],
  },
  FORM_PUBLISHER: {
    name: 'Người ban hành mẫu đơn',
    description: 'Thẩm định, ban hành và quản lý trạng thái mẫu đơn.',
    permissions: ['FORM_VIEW', 'FORM_REVIEW', 'FORM_MANAGE'],
  },
  WORKFLOW_MANAGER: {
    name: 'Người quản lý quy trình',
    description: 'Cấu hình, mô phỏng và kích hoạt quy trình phê duyệt.',
    permissions: ['ORGANIZATION_VIEW', 'FORM_VIEW', 'WORKFLOW_VIEW', 'WORKFLOW_UPDATE', 'WORKFLOW_MANAGE'],
  },
  DELEGATION_RECIPIENT: {
    name: 'Người nhận ủy quyền',
    description: 'Có thể được chọn để xử lý thay trong phạm vi được cấp, chỉ trên nhiệm vụ được chuyển.',
    permissions: ['TASK_RECEIVE'],
  },
  SLA_VIEWER: {
    name: 'Người theo dõi thời hạn',
    description: 'Xem thời gian xử lý và các bước quá hạn trong phạm vi được cấp.',
    permissions: ['METRICS_VIEW'],
  },
  AUDIT_VIEWER: {
    name: 'Kiểm tra viên nhật ký',
    description: 'Tra cứu nhật ký xử lý đơn trong phạm vi được giao.',
    permissions: ['AUDIT_LOG_VIEW'],
  },
};

async function seedDefaultRole(tx, code) {
  const { name, description, permissions } = defaultRoles[code];
  const role = await tx.systemRole.upsert({
    where: { code },
    update: { name, description },
    create: { code, name, description },
  });
  await seedRolePermissions(tx, role.id, permissions);
  return role;
}

async function seedDefaultRoleCatalog(tx) {
  await seedPermissionCatalog(tx);
  for (const { code, name } of permissionCatalog) {
    await tx.permission.updateMany({ where: { code, NOT: { name } }, data: { name } });
  }
  const roles = {};
  for (const code of Object.keys(defaultRoles)) {
    roles[code] = await seedDefaultRole(tx, code);
  }
  return roles;
}

module.exports = { seedDefaultRole, seedDefaultRoleCatalog };
