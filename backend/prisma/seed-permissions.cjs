const permissionNames = {
  USER_VIEW: 'Xem danh sách nhân viên',
  USER_CREATE: 'Cấp tài khoản',
  USER_UPDATE: 'Cập nhật trạng thái tài khoản',
  ORGANIZATION_VIEW: 'Xem cơ cấu tổ chức',
  ORGANIZATION_MANAGE: 'Quản lý cơ cấu tổ chức',
  ROLE_ASSIGN: 'Quản lý vai trò',
  FORM_VIEW: 'Xem mẫu biểu',
  FORM_CREATE: 'Tạo mẫu biểu',
  FORM_UPDATE: 'Chỉnh sửa mẫu biểu',
  FORM_REVIEW: 'Kiểm duyệt mẫu biểu',
  FORM_MANAGE: 'Quản lý mẫu biểu',
  WORKFLOW_VIEW: 'Xem quy trình duyệt',
  WORKFLOW_UPDATE: 'Cấu hình quy trình duyệt',
  WORKFLOW_MANAGE: 'Kích hoạt quy trình duyệt',
  REQUEST_VIEW: 'Xem đơn',
  REQUEST_CREATE: 'Tạo đơn',
  REQUEST_SUBMIT: 'Gửi đơn',
  REQUEST_CANCEL: 'Hủy đơn',
  REQUEST_APPROVE: 'Duyệt đơn',
  REQUEST_REJECT: 'Từ chối đơn',
  TASK_RECEIVE: 'Nhận ủy quyền xử lý nhiệm vụ',
  TASK_DELEGATE: 'Ủy quyền phê duyệt',
  METRICS_VIEW: 'Xem báo cáo thời hạn',
  AI_MANAGE: 'Quản lý AI và hạn mức',
  FORM_STATS_VIEW: 'Xem thống kê biểu mẫu',
  REQUEST_LOOKUP: 'Tra cứu hồ sơ yêu cầu',
  SLA_OPERATE: 'Chạy kiểm tra thời hạn toàn tổ chức',
  AUDIT_LOG_VIEW: 'Xem nhật ký hoạt động',
};

const permissionCatalog = Object.entries(permissionNames).map(
  ([code, name]) => ({
    code,
    name,
  }),
);

function seedPermissionCatalog(db) {
  return db.permission.createMany({
    data: permissionCatalog,
    skipDuplicates: true,
  });
}

async function seedRolePermissions(tx, systemRoleId, codes) {
  await tx.permission.createMany({
    data: codes.map((code) => ({ code, name: permissionNames[code] })),
    skipDuplicates: true,
  });
  const permissions = await tx.permission.findMany({
    where: { code: { in: codes } },
    select: { id: true },
  });
  await tx.rolePermission.createMany({
    data: permissions.map(({ id: permissionId }) => ({
      systemRoleId,
      permissionId,
    })),
    skipDuplicates: true,
  });
}

module.exports = {
  permissionCatalog,
  seedPermissionCatalog,
  seedRolePermissions,
};
