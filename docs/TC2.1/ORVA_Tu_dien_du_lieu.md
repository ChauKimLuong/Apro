# PHỤ LỤC SRS – TỪ ĐIỂN DỮ LIỆU ORVA

Baseline: 12/12/2026, HEAD 6bb86bf; trích trực tiếp backend/prisma/models (26 model, 20 enum, 10 tệp). Mỗi bảng liệt kê trường scalar/enum lưu trữ vật lý, không tính thuộc tính Prisma relation ảo. Ký hiệu ? là nullable, [] là mảng. PK/UK/FK và index cấp model lấy từ schema; CHECK/trigger và quy tắc nghiệp vụ xem migrations và SRS/SDD.

## AuditLog (audit_logs)

Sự kiện truy vết nghiệp vụ. Nguồn: `backend/prisma/models/audit.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| id | id | Uuid / String | Không | Định danh bản ghi; `@id @default(dbgenerated("gen_random_uuid()"))` |
| formTemplateId | form_template_id | Uuid / String? | Có | Định danh biểu mẫu |
| workflowId | workflow_id | Uuid / String? | Có | Định danh phiên bản quy trình đã chọn |
| requestId | request_id | Uuid / String? | Có | Hồ sơ liên quan |
| approvalTaskId | approval_task_id | Uuid / String? | Có | Nhiệm vụ liên quan; `@unique(map: "ux_audit_logs_approval_task")` |
| actorAssignmentId | actor_assignment_id | Uuid / String | Không | Phân công thực sự thực hiện hành động |
| eventType | event_type | AuditEventType / AuditEventType | Không | Loại sự kiện audit |
| details | details | JsonB / Json? | Có | Metadata bổ sung của sự kiện |
| occurredAt | occurred_at | Timestamptz(6) / DateTime | Không | Thời điểm sự kiện xảy ra; `@default(now())` |

**Quan hệ FK và ràng buộc cấp bảng:**

- `formTemplate FormTemplate?      @relation(fields: [formTemplateId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_audit_logs_form_template")`
- `workflow     Workflow?          @relation(fields: [workflowId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_audit_logs_workflow")`
- `request      Request?           @relation(fields: [requestId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_audit_logs_request")`
- `approvalTask ApprovalTask?      @relation(fields: [approvalTaskId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_audit_logs_approval_task")`
- `actor        EmployeeAssignment @relation(fields: [actorAssignmentId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_audit_logs_actor_assignment")`
- `@@index([formTemplateId, occurredAt], map: "ix_audit_logs_form_occurred")`
- `@@index([workflowId, occurredAt], map: "ix_audit_logs_workflow_occurred")`
- `@@index([requestId, occurredAt], map: "ix_audit_logs_request_occurred")`

## User (users)

Tài khoản đăng nhập. Nguồn: `backend/prisma/models/auth.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| id | id | Uuid / String | Không | Định danh bản ghi; `@id @default(dbgenerated("gen_random_uuid()"))` |
| fullName | full_name | text / String | Không | Họ tên người dùng |
| email | email | text / String | Không | Địa chỉ email định danh tài khoản; `@unique(map: "ux_users_email")` |
| status | status | UserStatus / UserStatus | Không | Trạng thái vòng đời / hiệu lực theo enum; `@default(ACTIVE)` |
| passwordHash | password_hash | text / String | Không | Giá trị băm mật khẩu |
| temporaryPasswordExpiresAt | temporary_password_expires_at | Timestamptz(3) / DateTime? | Có | Thời điểm hết hạn mật khẩu tạm |

**Quan hệ FK và ràng buộc cấp bảng:**

- Không có thêm ràng buộc cấp bảng ngoài trường đã liệt kê.

## AuthSession (auth_sessions)

Phiên đăng nhập phía máy chủ. Nguồn: `backend/prisma/models/auth.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| tokenHash | token_hash | text / String | Không | Giá trị băm token phiên; `@id` |
| userId | user_id | Uuid / String | Không | Tài khoản liên quan |
| expiresAt | expires_at | Timestamptz(3) / DateTime | Không | Thời điểm hết hạn |

**Quan hệ FK và ràng buộc cấp bảng:**

- `user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)`
- `@@index([userId])`

## PasswordResetCode (password_reset_codes)

Mã khôi phục mật khẩu. Nguồn: `backend/prisma/models/auth.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| userId | user_id | Uuid / String | Không | Tài khoản liên quan; `@id` |
| codeHash | code_hash | text / String | Không | Giá trị băm mã khôi phục |
| issuedAt | issued_at | Timestamptz(3) / DateTime | Không | Thời điểm phát mã; `@default(now())` |
| expiresAt | expires_at | Timestamptz(3) / DateTime | Không | Thời điểm hết hạn |
| failedAttempts | failed_attempts | integer / Int | Không | Số lần xác minh mã thất bại; `@default(0)` |
| consumedAt | consumed_at | Timestamptz(3) / DateTime? | Có | Thời điểm mã đã được sử dụng |

**Quan hệ FK và ràng buộc cấp bảng:**

- `user User @relation(fields: [userId], references: [id], onDelete: Cascade)`

## Permission (permissions)

Quyền thao tác nguyên tử. Nguồn: `backend/prisma/models/authorization.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| id | id | Uuid / String | Không | Định danh bản ghi; `@id @default(dbgenerated("gen_random_uuid()"))` |
| code | code | PermissionCode / PermissionCode | Không | Mã định danh nghiệp vụ; `@unique` |
| name | name | text / String | Không | Tên hiển thị |

**Quan hệ FK và ràng buộc cấp bảng:**

- Không có thêm ràng buộc cấp bảng ngoài trường đã liệt kê.

## SystemRole (system_roles)

Vai trò hệ thống. Nguồn: `backend/prisma/models/authorization.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| id | id | Uuid / String | Không | Định danh bản ghi; `@id @default(dbgenerated("gen_random_uuid()"))` |
| name | name | text / String | Không | Tên hiển thị |
| description | description | text / String? | Có | Mô tả |
| code | code | text / String | Không | Mã định danh nghiệp vụ; `@unique` |
| isActive | is_active | boolean / Boolean | Không | Cờ hoạt động; `@default(true)` |

**Quan hệ FK và ràng buộc cấp bảng:**

- Không có thêm ràng buộc cấp bảng ngoài trường đã liệt kê.

## RoleAssignment (role_assignments)

Gán vai trò cho phân công. Nguồn: `backend/prisma/models/authorization.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| id | id | Uuid / String | Không | Định danh bản ghi; `@id @default(dbgenerated("gen_random_uuid()"))` |
| employeeAssignmentId | employee_assignment_id | Uuid / String | Không | Phân công được cấp vai trò |
| systemRoleId | system_role_id | Uuid / String | Không | Vai trò hệ thống được gán |
| scopeType | scope_type | RoleScopeType / RoleScopeType | Không | Phạm vi quyền toàn cục hoặc đơn vị |
| validFrom | valid_from | Timestamptz(6) / DateTime | Không | Thời điểm bắt đầu hiệu lực |
| validUntil | valid_until | Timestamptz(6) / DateTime? | Có | Thời điểm hết hiệu lực |
| revokedAt | revoked_at | Timestamptz(6) / DateTime? | Có | Thời điểm thu hồi |

**Quan hệ FK và ràng buộc cấp bảng:**

- `employeeAssignment EmployeeAssignment @relation(fields: [employeeAssignmentId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_role_assignments_employee")`
- `systemRole         SystemRole         @relation(fields: [systemRoleId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_role_assignments_role")`
- `@@index([employeeAssignmentId], map: "ix_role_assignments_employee")`
- `@@index([systemRoleId], map: "ix_role_assignments_role")`

## RolePermission (role_permissions)

Liên kết vai trò–quyền. Nguồn: `backend/prisma/models/authorization.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| systemRoleId | system_role_id | Uuid / String | Không | Vai trò hệ thống được gán |
| permissionId | permission_id | Uuid / String | Không | Quyền được liên kết |

**Quan hệ FK và ràng buộc cấp bảng:**

- `systemRole SystemRole @relation(fields: [systemRoleId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_role_permissions_role")`
- `permission Permission @relation(fields: [permissionId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_role_permissions_permission")`
- `@@id([systemRoleId, permissionId])`

## FormPreset (form_presets)

Mẫu trường/gợi ý thiết kế. Nguồn: `backend/prisma/models/form-presets.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| code | code | VarChar(51) / String | Không | Mã định danh nghiệp vụ; `@id` |
| kind | kind | FormPresetKind / FormPresetKind | Không | Loại preset |
| name | name | VarChar(120) / String | Không | Tên hiển thị |
| description | description | text / String | Không | Mô tả; `@default("")` |
| sortOrder | sort_order | integer / Int | Không | Thứ tự hiển thị |

**Quan hệ FK và ràng buộc cấp bảng:**

- Không có thêm ràng buộc cấp bảng ngoài trường đã liệt kê.

## FormPresetField (form_preset_fields)

Trường của preset. Nguồn: `backend/prisma/models/form-presets.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| presetCode | preset_code | VarChar(51) / String | Không | Mã preset cha |
| key | key | VarChar(64) / String | Không | Khóa dữ liệu trong định nghĩa trường |
| label | label | VarChar(120) / String | Không | Nhãn hiển thị |
| type | type | FieldType / FieldType | Không | Loại theo enum |
| isRequired | is_required | boolean / Boolean | Không | Bắt buộc nhập; `@default(false)` |
| options | options | VarChar(120)[] / String[] | Không | Tập lựa chọn cho trường SELECT; `@default([])` |
| sortOrder | sort_order | integer / Int | Không | Thứ tự hiển thị |

**Quan hệ FK và ràng buộc cấp bảng:**

- `preset FormPreset @relation(fields: [presetCode], references: [code], onDelete: NoAction, onUpdate: NoAction, map: "fk_form_preset_fields_preset")`
- `@@id([presetCode, key])`
- `@@unique([presetCode, sortOrder])`

## FormTemplate (form_templates)

Định danh và trạng thái biểu mẫu. Nguồn: `backend/prisma/models/forms.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| id | id | Uuid / String | Không | Định danh bản ghi; `@id @default(dbgenerated("gen_random_uuid()"))` |
| code | code | text / String | Không | Mã định danh nghiệp vụ; `@unique` |
| status | status | FormTemplateStatus / FormTemplateStatus | Không | Trạng thái vòng đời / hiệu lực theo enum; `@default(DRAFT)` |
| version | version | integer / Int | Không | Số phiên bản; `@default(1)` |
| createdByAssignmentId | created_by_assignment_id | Uuid / String | Không | Phân công tạo mẫu |
| targetOrganizationalUnitId | target_organizational_unit_id | Uuid / String | Không | Đơn vị được áp dụng mẫu |
| reviewerAssignmentId | reviewer_assignment_id | Uuid / String? | Có | Phân công thẩm định |
| reviewComment | review_comment | text / String? | Có | Nhận xét thẩm định |
| createdAt | created_at | Timestamptz(6) / DateTime | Không | Thời điểm tạo; `@default(now())` |
| submittedAt | submitted_at | Timestamptz(6) / DateTime? | Có | Thời điểm gửi |
| reviewedAt | reviewed_at | Timestamptz(6) / DateTime? | Có | Thời điểm thẩm định |
| deletedAt | deleted_at | Timestamptz(6) / DateTime? | Có | Thời điểm xóa mềm |

**Quan hệ FK và ràng buộc cấp bảng:**

- `creator                  EmployeeAssignment     @relation("FormCreator", fields: [createdByAssignmentId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_templates_creator")`
- `targetOrganizationalUnit OrganizationalUnit     @relation("FormTargetUnit", fields: [targetOrganizationalUnitId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_templates_target_unit")`
- `reviewer                 EmployeeAssignment?    @relation("FormReviewer", fields: [reviewerAssignmentId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_templates_reviewer")`
- `currentRevision          FormTemplateRevision   @relation("FormCurrentRevision", fields: [id, version], references: [formTemplateId, version], onDelete: NoAction, onUpdate: NoAction, map: "fk_templates_current_revision")`
- `@@unique([id, version])`

## FormTemplateRevision (form_template_revisions)

Phiên bản định nghĩa biểu mẫu. Nguồn: `backend/prisma/models/forms.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| formTemplateId | form_template_id | Uuid / String | Không | Định danh biểu mẫu |
| version | version | integer / Int | Không | Số phiên bản |
| name | name | text / String | Không | Tên hiển thị |
| leaveDaysConfig | leave_days_config | jsonb / Json? | Có | Cấu hình tính số ngày nghỉ (JSONB) |
| createdAt | created_at | Timestamptz(6) / DateTime | Không | Thời điểm tạo; `@default(now())` |

**Quan hệ FK và ràng buộc cấp bảng:**

- `template   FormTemplate  @relation("FormRevisions", fields: [formTemplateId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_revisions_template")`
- `@@id([formTemplateId, version])`

## FormTemplateWorkingDraft (form_template_working_drafts)

Bản làm việc của revision mới. Nguồn: `backend/prisma/models/forms.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| formTemplateId | form_template_id | Uuid / String | Không | Định danh biểu mẫu; `@id` |
| baseVersion | base_version | integer / Int | Không | Phiên bản cơ sở của working draft |
| version | version | integer / Int | Không | Số phiên bản |
| authorAssignmentId | author_assignment_id | Uuid / String | Không | Phân công tác giả bản làm việc |
| status | status | FormTemplateWorkingDraftStatus / FormTemplateWorkingDraftStatus | Không | Trạng thái vòng đời / hiệu lực theo enum; `@default(DRAFT)` |
| submittedAt | submitted_at | Timestamptz(6) / DateTime? | Có | Thời điểm gửi |
| reviewComment | review_comment | text / String? | Có | Nhận xét thẩm định |

**Quan hệ FK và ràng buộc cấp bảng:**

- `template FormTemplate         @relation(fields: [formTemplateId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_working_drafts_template")`
- `revision FormTemplateRevision @relation("FormWorkingRevision", fields: [formTemplateId, version], references: [formTemplateId, version], onDelete: NoAction, onUpdate: NoAction, map: "fk_working_drafts_revision")`
- `author   EmployeeAssignment   @relation("FormWorkingAuthor", fields: [authorAssignmentId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_working_drafts_author")`
- `@@unique([formTemplateId, version], map: "ux_working_drafts_template_version")`

## FormField (form_fields)

Định nghĩa trường theo revision. Nguồn: `backend/prisma/models/forms.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| id | id | Uuid / String | Không | Định danh bản ghi; `@id @default(dbgenerated("gen_random_uuid()"))` |
| formTemplateId | form_template_id | Uuid / String | Không | Định danh biểu mẫu |
| templateVersion | template_version | integer / Int | Không | Phiên bản biểu mẫu tham chiếu |
| key | key | text / String | Không | Khóa dữ liệu trong định nghĩa trường |
| label | label | text / String | Không | Nhãn hiển thị |
| type | type | FieldType / FieldType | Không | Loại theo enum |
| isRequired | is_required | boolean / Boolean | Không | Bắt buộc nhập; `@default(false)` |
| sortOrder | sort_order | integer / Int | Không | Thứ tự hiển thị |
| options | options | text[] / String[] | Không | Tập lựa chọn cho trường SELECT; `@default([])` |

**Quan hệ FK và ràng buộc cấp bảng:**

- `revision FormTemplateRevision @relation(fields: [formTemplateId, templateVersion], references: [formTemplateId, version], onDelete: NoAction, onUpdate: NoAction, map: "fk_fields_revision")`
- `@@unique([formTemplateId, templateVersion, key])`
- `@@unique([formTemplateId, templateVersion, sortOrder])`

## Notification (notifications)

Thông báo trong ứng dụng. Nguồn: `backend/prisma/models/notification.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| id | id | Uuid / String | Không | Định danh bản ghi; `@id @default(dbgenerated("gen_random_uuid()"))` |
| requestId | request_id | Uuid / String | Không | Hồ sơ liên quan |
| approvalTaskId | approval_task_id | Uuid / String? | Có | Nhiệm vụ liên quan |
| recipientAssignmentId | recipient_assignment_id | Uuid / String | Không | Phân công nhận thông báo |
| type | type | NotificationType / NotificationType | Không | Loại theo enum |
| title | title | text / String | Không | Tiêu đề thông báo |
| message | message | text / String | Không | Nội dung thông báo |
| createdAt | created_at | Timestamptz(6) / DateTime | Không | Thời điểm tạo; `@default(now())` |
| readAt | read_at | Timestamptz(6) / DateTime? | Có | Thời điểm đọc |

**Quan hệ FK và ràng buộc cấp bảng:**

- `request   Request            @relation(fields: [requestId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_notifications_request")`
- `task      ApprovalTask?      @relation(fields: [approvalTaskId, requestId], references: [id, requestId], onDelete: NoAction, onUpdate: NoAction, map: "fk_notifications_task_request")`
- `recipient EmployeeAssignment @relation(fields: [recipientAssignmentId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_notifications_recipient")`
- `@@unique([approvalTaskId, type, recipientAssignmentId], map: "ux_notifications_task_type_recipient")`
- `@@index([recipientAssignmentId, createdAt(sort: Desc)], map: "ix_notifications_recipient_created")`

## OrganizationalUnit (organizational_units)

Đơn vị thuộc cây doanh nghiệp. Nguồn: `backend/prisma/models/organization.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| id | id | Uuid / String | Không | Định danh bản ghi; `@id @default(dbgenerated("gen_random_uuid()"))` |
| name | name | text / String | Không | Tên hiển thị |
| type | type | OrganizationalUnitType / OrganizationalUnitType | Không | Loại theo enum |
| status | status | OrganizationalUnitStatus / OrganizationalUnitStatus | Không | Trạng thái vòng đời / hiệu lực theo enum; `@default(ACTIVE)` |
| parentId | parent_id | Uuid / String? | Có | Đơn vị cha |

**Quan hệ FK và ràng buộc cấp bảng:**

- `parent                OrganizationalUnit?  @relation("UnitHierarchy", fields: [parentId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_units_parent")`

## Position (positions)

Chức danh. Nguồn: `backend/prisma/models/organization.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| id | id | Uuid / String | Không | Định danh bản ghi; `@id @default(dbgenerated("gen_random_uuid()"))` |
| name | name | text / String | Không | Tên hiển thị |
| type | type | PositionType / PositionType | Không | Loại theo enum |
| status | status | PositionStatus / PositionStatus | Không | Trạng thái vòng đời / hiệu lực theo enum; `@default(ACTIVE)` |

**Quan hệ FK và ràng buộc cấp bảng:**

- Không có thêm ràng buộc cấp bảng ngoài trường đã liệt kê.

## EmployeeAssignment (employee_assignments)

Phân công nhân sự và quan hệ quản lý. Nguồn: `backend/prisma/models/organization.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| id | id | Uuid / String | Không | Định danh bản ghi; `@id @default(dbgenerated("gen_random_uuid()"))` |
| userId | user_id | Uuid / String | Không | Tài khoản liên quan |
| organizationalUnitId | organizational_unit_id | Uuid / String | Không | Đơn vị của phân công |
| positionId | position_id | Uuid / String | Không | Chức danh của phân công |
| managerAssignmentId | manager_assignment_id | Uuid / String? | Có | Phân công quản lý trực tiếp |
| type | type | AssignmentType / AssignmentType | Không | Loại theo enum |
| isPrimary | is_primary | boolean / Boolean | Không | Cờ phân công chính; `@default(false)` |
| startedAt | started_at | Timestamptz(6) / DateTime | Không | Thời điểm bắt đầu phân công |
| endedAt | ended_at | Timestamptz(6) / DateTime? | Có | Thời điểm kết thúc phân công |

**Quan hệ FK và ràng buộc cấp bảng:**

- `user                  User                 @relation(fields: [userId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_assignments_user")`
- `organizationalUnit    OrganizationalUnit   @relation(fields: [organizationalUnitId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_assignments_unit")`
- `position              Position             @relation(fields: [positionId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_assignments_position")`
- `manager               EmployeeAssignment?  @relation("AssignmentManagement", fields: [managerAssignmentId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_assignments_manager")`
- `@@unique([id, userId])`
- `@@index([userId], map: "ix_assignments_user")`
- `@@index([positionId], map: "ix_assignments_position")`

## Request (requests)

Hồ sơ yêu cầu và trạng thái hiện hành. Nguồn: `backend/prisma/models/requests.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| id | id | Uuid / String | Không | Định danh bản ghi; `@id @default(dbgenerated("gen_random_uuid()"))` |
| formTemplateId | form_template_id | Uuid / String | Không | Định danh biểu mẫu |
| templateVersion | template_version | integer / Int | Không | Phiên bản biểu mẫu tham chiếu |
| draftVersion | draft_version | integer / Int | Không | Số phiên bản cập nhật bản nháp; `@default(1)` |
| currentRound | current_round | integer / Int | Không | Vòng gửi hiện tại (0 trước gửi); `@default(0)` |
| workflowId | workflow_id | Uuid / String? | Có | Định danh phiên bản quy trình đã chọn |
| requesterAssignmentId | requester_assignment_id | Uuid / String | Không | Phân công người tạo hồ sơ |
| status | status | RequestStatus / RequestStatus | Không | Trạng thái vòng đời / hiệu lực theo enum; `@default(DRAFT)` |
| formData | form_data | JsonB / Json | Không | Dữ liệu hồ sơ/snapshot JSONB |
| createdAt | created_at | Timestamptz(6) / DateTime | Không | Thời điểm tạo; `@default(now())` |
| submittedAt | submitted_at | Timestamptz(6) / DateTime? | Có | Thời điểm gửi |
| decidedAt | decided_at | Timestamptz(6) / DateTime? | Có | Thời điểm quyết định |

**Quan hệ FK và ràng buộc cấp bảng:**

- `templateRevision FormTemplateRevision @relation(fields: [formTemplateId, templateVersion], references: [formTemplateId, version], onDelete: NoAction, onUpdate: NoAction, map: "fk_requests_revision")`
- `workflow         Workflow?            @relation(fields: [workflowId, formTemplateId, templateVersion], references: [id, formTemplateId, templateVersion], onDelete: NoAction, onUpdate: NoAction, map: "fk_requests_workflow")`
- `requester        EmployeeAssignment   @relation(fields: [requesterAssignmentId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_requests_requester")`
- `@@unique([id, workflowId], map: "ux_requests_id_workflow")`
- `@@index([requesterAssignmentId, createdAt(sort: Desc)], map: "ix_requests_requester_created")`
- `@@index([workflowId], map: "ix_requests_workflow")`
- `@@index([formTemplateId, templateVersion], map: "ix_requests_revision")`

## RequestSubmission (request_submissions)

Bản lưu dữ liệu từng vòng gửi. Nguồn: `backend/prisma/models/requests.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| requestId | request_id | Uuid / String | Không | Hồ sơ liên quan |
| round | round | integer / Int | Không | Số thứ tự vòng gửi |
| formData | form_data | JsonB / Json | Không | Dữ liệu hồ sơ/snapshot JSONB |
| submittedAt | submitted_at | Timestamptz(6) / DateTime | Không | Thời điểm gửi |

**Quan hệ FK và ràng buộc cấp bảng:**

- `request     Request                @relation(fields: [requestId], references: [id], onDelete: Cascade, onUpdate: NoAction, map: "fk_request_submissions_request")`
- `@@id([requestId, round])`

## RequestAttachment (request_attachments)

Tệp đính kèm và nội dung. Nguồn: `backend/prisma/models/requests.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| id | id | Uuid / String | Không | Định danh bản ghi; `@id @default(dbgenerated("gen_random_uuid()"))` |
| requestId | request_id | Uuid / String | Không | Hồ sơ liên quan |
| uploadedByAssignmentId | uploaded_by_assignment_id | Uuid / String | Không | Phân công tải tài liệu |
| fileName | file_name | VarChar(255) / String | Không | Tên tệp |
| mimeType | mime_type | text / String | Không | Kiểu MIME |
| sizeBytes | size_bytes | integer / Int | Không | Kích thước tệp theo byte |
| content | content | bytea / Bytes | Không | Nội dung nhị phân tệp |
| createdAt | created_at | Timestamptz(6) / DateTime | Không | Thời điểm tạo; `@default(now())` |
| archivedAt | archived_at | Timestamptz(6) / DateTime? | Có | Thời điểm lưu trữ mềm tệp |

**Quan hệ FK và ràng buộc cấp bảng:**

- `request     Request                @relation(fields: [requestId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_request_attachments_request")`
- `uploadedBy  EmployeeAssignment     @relation(fields: [uploadedByAssignmentId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_request_attachments_uploader")`
- `@@unique([requestId, id], map: "ux_request_attachments_request_id")`
- `@@index([requestId, archivedAt], map: "ix_request_attachments_request_archived")`

## SubmissionAttachment (submission_attachments)

Liên kết bản chụp tệp theo vòng. Nguồn: `backend/prisma/models/requests.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| requestId | request_id | Uuid / String | Không | Hồ sơ liên quan |
| round | round | integer / Int | Không | Số thứ tự vòng gửi |
| attachmentId | attachment_id | Uuid / String | Không | Định danh tệp đính kèm |

**Quan hệ FK và ràng buộc cấp bảng:**

- `submission RequestSubmission @relation(fields: [requestId, round], references: [requestId, round], onDelete: NoAction, onUpdate: NoAction, map: "fk_submission_attachments_round")`
- `attachment RequestAttachment @relation(fields: [requestId, attachmentId], references: [requestId, id], onDelete: NoAction, onUpdate: NoAction, map: "fk_submission_attachments_file")`
- `@@id([requestId, round, attachmentId])`
- `@@index([requestId, attachmentId], map: "ix_submission_attachments_file")`

## WorkflowStepRun (workflow_step_runs)

Lần thực thi một bước trong một vòng. Nguồn: `backend/prisma/models/workflow-execution.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| id | id | Uuid / String | Không | Định danh bản ghi; `@id @default(dbgenerated("gen_random_uuid()"))` |
| requestId | request_id | Uuid / String | Không | Hồ sơ liên quan |
| round | round | integer / Int | Không | Số thứ tự vòng gửi |
| workflowId | workflow_id | Uuid / String | Không | Định danh phiên bản quy trình đã chọn |
| workflowStepId | workflow_step_id | Uuid / String | Không | Bước định nghĩa được thực thi |
| status | status | StepRunStatus / StepRunStatus | Không | Trạng thái vòng đời / hiệu lực theo enum |
| conditionMatched | condition_matched | boolean / Boolean? | Có | Kết quả xét điều kiện, null khi vô điều kiện |
| blockedReason | blocked_reason | text / String? | Có | Lý do bước bị chặn |
| enteredAt | entered_at | Timestamptz(6) / DateTime | Không | Thời điểm mở bước |
| completedAt | completed_at | Timestamptz(6) / DateTime? | Có | Thời điểm kết thúc bước |

**Quan hệ FK và ràng buộc cấp bảng:**

- `submission RequestSubmission @relation(fields: [requestId, round], references: [requestId, round], onDelete: NoAction, onUpdate: NoAction, map: "fk_step_runs_submission")`
- `request    Request           @relation(fields: [requestId, workflowId], references: [id, workflowId], onDelete: NoAction, onUpdate: NoAction, map: "fk_step_runs_request_workflow")`
- `step       WorkflowStep      @relation(fields: [workflowStepId, workflowId], references: [id, workflowId], onDelete: NoAction, onUpdate: NoAction, map: "fk_step_runs_workflow_step")`
- `@@unique([requestId, round, workflowStepId], map: "ux_step_runs_request_round_step")`
- `@@unique([id, requestId], map: "ux_step_runs_id_request")`

## ApprovalTask (approval_tasks)

Nhiệm vụ và quyết định của một người duyệt. Nguồn: `backend/prisma/models/workflow-execution.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| id | id | Uuid / String | Không | Định danh bản ghi; `@id @default(dbgenerated("gen_random_uuid()"))` |
| stepRunId | step_run_id | Uuid / String | Không | Lần thực thi bước nguồn |
| requestId | request_id | Uuid / String | Không | Hồ sơ liên quan |
| assigneeAssignmentId | assignee_assignment_id | Uuid / String | Không | Phân công nhận nhiệm vụ |
| assigneeUserId | assignee_user_id | Uuid / String | Không | Tài khoản nhận nhiệm vụ, dùng chống trùng |
| status | status | ApprovalTaskStatus / ApprovalTaskStatus | Không | Trạng thái vòng đời / hiệu lực theo enum |
| createdAt | created_at | Timestamptz(6) / DateTime | Không | Thời điểm tạo |
| dueAt | due_at | Timestamptz(6) / DateTime? | Có | Hạn xử lý liên tục |
| remindAt | remind_at | Timestamptz(6) / DateTime? | Có | Mốc nhắc hạn |
| actorAssignmentId | actor_assignment_id | Uuid / String? | Có | Phân công thực sự thực hiện hành động |
| decisionComment | decision_comment | Text / String? | Có | Nội dung nhận xét/quyết định |
| decidedAt | decided_at | Timestamptz(6) / DateTime? | Có | Thời điểm quyết định |

**Quan hệ FK và ràng buộc cấp bảng:**

- `stepRun       WorkflowStepRun     @relation(fields: [stepRunId, requestId], references: [id, requestId], onDelete: NoAction, onUpdate: NoAction, map: "fk_approval_tasks_step_run")`
- `assignee      EmployeeAssignment  @relation("ApprovalTaskAssignee", fields: [assigneeAssignmentId, assigneeUserId], references: [id, userId], onDelete: NoAction, onUpdate: NoAction, map: "fk_approval_tasks_assignee")`
- `actor         EmployeeAssignment? @relation("ApprovalTaskActor", fields: [actorAssignmentId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_approval_tasks_actor")`
- `@@unique([stepRunId, assigneeUserId], map: "ux_approval_tasks_step_user")`
- `@@unique([id, requestId], map: "ux_approval_tasks_id_request")`
- `@@index([assigneeAssignmentId, status], map: "ix_approval_tasks_assignee_status")`
- `@@index([requestId], map: "ix_approval_tasks_request")`

## Workflow (workflows)

Phiên bản quy trình. Nguồn: `backend/prisma/models/workflows.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| id | id | Uuid / String | Không | Định danh bản ghi; `@id @default(dbgenerated("gen_random_uuid()"))` |
| formTemplateId | form_template_id | Uuid / String | Không | Định danh biểu mẫu |
| templateVersion | template_version | integer / Int | Không | Phiên bản biểu mẫu tham chiếu |
| version | version | integer / Int | Không | Số phiên bản |
| status | status | WorkflowStatus / WorkflowStatus | Không | Trạng thái vòng đời / hiệu lực theo enum; `@default(DRAFT)` |
| createdAt | created_at | Timestamptz(6) / DateTime | Không | Thời điểm tạo; `@default(now())` |

**Quan hệ FK và ràng buộc cấp bảng:**

- `templateRevision FormTemplateRevision @relation(fields: [formTemplateId, templateVersion], references: [formTemplateId, version], onDelete: NoAction, onUpdate: NoAction, map: "fk_workflows_template_revision")`
- `@@unique([formTemplateId, templateVersion, version], map: "ux_workflows_template_revision_version")`
- `@@unique([id, formTemplateId, templateVersion], map: "ux_workflows_id_template_revision")`

## WorkflowStep (workflow_steps)

Cấu hình một bước tuần tự. Nguồn: `backend/prisma/models/workflows.prisma`.

| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |
| --- | --- | --- | --- | --- |
| id | id | Uuid / String | Không | Định danh bản ghi; `@id @default(dbgenerated("gen_random_uuid()"))` |
| workflowId | workflow_id | Uuid / String | Không | Định danh phiên bản quy trình đã chọn |
| stepIndex | step_index | integer / Int | Không | Thứ tự bước trong workflow |
| name | name | text / String | Không | Tên hiển thị |
| mode | mode | StepMode / StepMode | Không | Quy tắc tổng hợp ALL/ANY |
| approverRules | approver_rules | JsonB / Json | Không | Mảng cấu hình xác định người duyệt JSONB |
| conditionMode | condition_mode | ConditionMode / ConditionMode | Không | ALL (AND) hoặc ANY (OR); `@default(ALL)` |
| conditions | conditions | JsonB / Json? | Có | Điều kiện thực hiện bước JSONB, null nếu vô điều kiện |
| slaMinutes | sla_minutes | integer / Int? | Có | Thời hạn xử lý tính bằng phút liên tục |
| remindBeforeMinutes | remind_before_minutes | integer / Int? | Có | Số phút nhắc trước hạn |
| escalationAssignmentId | escalation_assignment_id | Uuid / String? | Có | Phân công nhận thông báo chuyển cấp |

**Quan hệ FK và ràng buộc cấp bảng:**

- `workflow             Workflow            @relation(fields: [workflowId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_workflow_steps_workflow")`
- `escalationAssignment EmployeeAssignment? @relation(fields: [escalationAssignmentId], references: [id], onDelete: NoAction, onUpdate: NoAction, map: "fk_workflow_steps_escalation")`
- `@@unique([workflowId, stepIndex], map: "ux_workflow_steps_workflow_index")`
- `@@unique([id, workflowId], map: "ux_workflow_steps_id_workflow")`

## Danh mục enum

- **AuditEventType** (audit.prisma): FORM_TEMPLATE_SUBMITTED, FORM_TEMPLATE_RETURNED, FORM_TEMPLATE_APPROVED, FORM_TEMPLATE_DEACTIVATED, FORM_TEMPLATE_REACTIVATED, FORM_TEMPLATE_PUBLISHED, WORKFLOW_STATUS_CHANGED, APPROVAL_TASK_APPROVED, APPROVAL_TASK_REJECTED, APPROVAL_TASK_REVISION_REQUESTED, REQUEST_RESUBMITTED.
- **UserStatus** (auth.prisma): ACTIVE, INACTIVE, LOCKED.
- **PermissionCode** (authorization.prisma): USER_VIEW, USER_CREATE, USER_UPDATE, ORGANIZATION_VIEW, ORGANIZATION_MANAGE, ROLE_ASSIGN, FORM_VIEW, FORM_CREATE, FORM_UPDATE, FORM_REVIEW, FORM_MANAGE, WORKFLOW_VIEW, WORKFLOW_UPDATE, WORKFLOW_MANAGE, REQUEST_CREATE, REQUEST_VIEW, REQUEST_SUBMIT, REQUEST_CANCEL, REQUEST_APPROVE, REQUEST_REJECT, AUDIT_LOG_VIEW.
- **RoleScopeType** (authorization.prisma): GLOBAL, ORGANIZATIONAL_UNIT.
- **FormPresetKind** (form-presets.prisma): PALETTE, STARTER.
- **FormTemplateStatus** (forms.prisma): DRAFT, PENDING_REVIEW, RETURNED, ACTIVE, INACTIVE.
- **FieldType** (forms.prisma): TEXT, TEXTAREA, NUMBER, DATE, CHECKBOX, SELECT.
- **FormTemplateWorkingDraftStatus** (forms.prisma): DRAFT, PENDING_REVIEW, RETURNED.
- **NotificationType** (notification.prisma): APPROVAL_REQUIRED, APPROVAL_REMINDER, APPROVAL_OVERDUE, REQUEST_APPROVED, REQUEST_REJECTED, REQUEST_REVISION_REQUESTED.
- **OrganizationalUnitType** (organization.prisma): COMPANY, DIVISION, DEPARTMENT, TEAM.
- **OrganizationalUnitStatus** (organization.prisma): ACTIVE, INACTIVE.
- **PositionType** (organization.prisma): STAFF, LEADER, MANAGER, EXECUTIVE.
- **PositionStatus** (organization.prisma): ACTIVE, INACTIVE, LOCKED.
- **AssignmentType** (organization.prisma): OFFICIAL, CONCURRENT, TEMPORARY.
- **RequestStatus** (requests.prisma): DRAFT, PENDING, NEEDS_REVISION, APPROVED, REJECTED, CANCELLED.
- **StepRunStatus** (workflow-execution.prisma): RUNNING, BLOCKED, SKIPPED, APPROVED, REVISION_REQUESTED, REJECTED, CANCELLED.
- **ApprovalTaskStatus** (workflow-execution.prisma): PENDING, REVISION_REQUESTED, APPROVED, REJECTED, CANCELLED.
- **WorkflowStatus** (workflows.prisma): DRAFT, ACTIVE, INACTIVE.
- **StepMode** (workflows.prisma): ALL, ANY.
- **ConditionMode** (workflows.prisma): ALL, ANY.

## Ràng buộc xuyên bảng và kiểm chứng

- BR-08, BR-14: FK ghép của Request đến revision và workflow; dữ liệu vòng gửi gắn ID revision đã chốt.
- BR-16, BR-19: unique step run theo request, vòng, step; unique task theo stepRun/user; unique audit theo task.
- BR-17: FK ghép SubmissionAttachment bảo đảm tệp thuộc đúng Request và vòng gửi.
- BR-05: kiểm tra quyền, phạm vi, hiệu lực ở backend; schema không thể thay toàn bộ kiểm tra nghiệp vụ.
- BR-21: transaction và khóa request bảo đảm nhất quán; FK và unique là lớp bảo vệ bổ sung.
- BR-23: unique notification theo task/type/recipient; các sự kiện có taskId null không có cùng bảo đảm unique như giá trị khác null.
- F-11 chưa có bảng riêng ở baseline. Không đưa mô hình ủy quyền giả vào từ điển hiện trạng.

## Bổ sung ràng buộc từ migration SQL

| Migration | Ràng buộc đáng chú ý |
| --- | --- |
| 20261203180000_activate_workflows | Unique index có điều kiện cho workflow ACTIVE theo biểu mẫu; kiểm tra đối tượng audit. |
| 20261204090000_create_requests | CHECK dữ liệu form; workflow_id và submitted_at đồng thời null hoặc không null; DRAFT chưa gửi; decided_at chỉ với APPROVED/REJECTED; thứ tự thời điểm. |
| 20261204233400_add_request_draft_version | draft_version > 0. |
| 20261206000000_create_workflow_execution | Unique partial index ux_step_runs_one_open_per_request, chỉ một run RUNNING/BLOCKED mỗi request. |
| 20261206010000_record_approval_task_decisions | CHECK actor_assignment_id null hoặc bằng assignee_assignment_id; decided_at không trước created_at. Cần thay đổi có kiểm soát nếu hiện thực ủy quyền thay mặt. |
| 20261207110000_create_request_result_notifications | Unique index thông báo kết quả theo request/type/recipient; đọc các migration tiếp theo khi kiểm tra vòng gửi. |
| 20261208090000_add_request_revision_rounds | Round >0 ở submission; kiểm tra round và trạng thái; unique request/round/step; comment yêu cầu bổ sung. |
| 20261208110000_add_request_submission_attachments | CHECK kích thước/nội dung tệp và liên kết với hồ sơ; FK ghép cho snapshot. |

Migration SQL là lịch sử thay đổi, không chỉ schema hiện tại. Kiểm tra các migration sau đối với constraint được sửa/xóa trước khi chốt SDD.
