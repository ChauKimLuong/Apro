# Apro · ERD PostgreSQL

Phiên bản `20261216121000_attachment_blobs` gồm 35 bảng nghiệp vụ và 57 khóa ngoại. Nội dung tệp đính kèm và ảnh đại diện nằm trong PostgreSQL.

[Sơ đồ nền trước khi thêm thống kê và AI](erd-current.svg). Mỗi mã F biểu thị một khóa ngoại, kể cả khi khóa gồm nhiều cột. Số lượng liên kết dựa trên NULL và khóa duy nhất của PostgreSQL. Các điều kiện nghiệp vụ có thể giới hạn thêm.

## 01 · Tài khoản & phân quyền

```mermaid
erDiagram
    users ||--o| user_avatars : "F56 user_id"
    users ||..o{ auth_sessions : "F01 user_id"
    users ||--o| password_reset_codes : "F02 user_id"
    organizational_units |o..o{ organizational_units : "F03 parent_id"
    employee_assignments |o..o{ employee_assignments : "F04 manager_assignment_id"
    organizational_units ||..o{ employee_assignments : "F05 organizational_unit_id"
    positions ||..o{ employee_assignments : "F06 position_id"
    users ||..o{ employee_assignments : "F07 user_id"
    employee_assignments ||..o{ role_assignments : "F08 employee_assignment_id"
    system_roles ||..o{ role_assignments : "F09 system_role_id"
    permissions ||--o{ role_permissions : "F10 permission_id"
    system_roles ||--o{ role_permissions : "F11 system_role_id"
```

## 02 · Biểu mẫu & phiên bản

```mermaid
erDiagram
    form_presets ||--o{ form_preset_fields : "F12 preset_code"
    employee_assignments ||..o{ form_templates : "F13 created_by_assignment_id"
    form_template_revisions ||..o| form_templates : "F14 id, version"
    employee_assignments |o..o{ form_templates : "F15 reviewer_assignment_id"
    organizational_units ||..o{ form_templates : "F16 target_organizational_unit_id"
    form_templates ||--o{ form_template_revisions : "F17 form_template_id"
    employee_assignments ||..o{ form_template_working_drafts : "F18 author_assignment_id"
    form_templates ||--o| form_template_working_drafts : "F19 form_template_id"
    form_template_revisions ||..o| form_template_working_drafts : "F20 form_template_id, version"
    form_template_revisions ||..o{ form_fields : "F21 form_template_id, template_version"
```

## 03 · Quy trình & hồ sơ

```mermaid
erDiagram
    form_template_revisions ||..o{ workflows : "F22 form_template_id, template_version"
    employee_assignments |o..o{ workflow_steps : "F23 escalation_assignment_id"
    workflows ||..o{ workflow_steps : "F24 workflow_id"
    form_template_revisions ||..o{ requests : "F25 form_template_id, template_version"
    employee_assignments ||..o{ requests : "F26 requester_assignment_id"
    workflows |o..o{ requests : "F27 workflow_id, form_template_id, template_version"
    requests ||--o{ request_submissions : "F28 request_id"
    attachment_blobs ||..o{ request_attachments : "F57 checksum, size_bytes"
    requests ||..o{ request_attachments : "F29 request_id"
    employee_assignments ||..o{ request_attachments : "F30 uploaded_by_assignment_id"
    request_attachments ||--o{ submission_attachments : "F31 request_id, attachment_id"
    request_submissions ||--o{ submission_attachments : "F32 request_id, round"
    employee_assignments ||..o{ request_comments : "F33 author_id"
    requests ||..o{ request_comments : "F34 request_id"
```

## 04 · Phê duyệt & truy vết

```mermaid
erDiagram
    request_submissions ||..o{ workflow_step_runs : "F35 request_id, round"
    requests ||..o{ workflow_step_runs : "F36 request_id, workflow_id"
    workflow_steps ||..o{ workflow_step_runs : "F37 workflow_step_id, workflow_id"
    employee_assignments ||..o{ approval_delegations : "F38 delegate_id"
    employee_assignments ||..o{ approval_delegations : "F39 owner_id"
    employee_assignments |o..o{ approval_tasks : "F40 actor_assignment_id"
    employee_assignments ||..o{ approval_tasks : "F41 assignee_assignment_id, assignee_user_id"
    approval_delegations |o..o{ approval_tasks : "F42 delegation_id"
    workflow_step_runs ||..o{ approval_tasks : "F43 step_run_id, request_id"
    approval_tasks |o..o{ notifications : "F44 approval_task_id, request_id"
    employee_assignments ||..o{ notifications : "F45 recipient_assignment_id"
    requests ||..o{ notifications : "F46 request_id"
    employee_assignments ||..o{ audit_logs : "F47 actor_assignment_id"
    approval_tasks |o..o| audit_logs : "F48 approval_task_id"
    form_templates |o..o{ audit_logs : "F49 form_template_id"
    requests |o..o{ audit_logs : "F50 request_id"
    workflows |o..o{ audit_logs : "F51 workflow_id"
```

## Khóa ngoại

| Mã | Bảng con | Ràng buộc PostgreSQL | Cha / con → con / cha |
|---|---|---|---|
| F01 | `auth_sessions` | `FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE` | 1 → 0..* |
| F02 | `password_reset_codes` | `FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE` | 1 → 0..1 |
| F03 | `organizational_units` | `FOREIGN KEY (parent_id) REFERENCES organizational_units(id)` | 0..1 → 0..* |
| F04 | `employee_assignments` | `FOREIGN KEY (manager_assignment_id) REFERENCES employee_assignments(id)` | 0..1 → 0..* |
| F05 | `employee_assignments` | `FOREIGN KEY (organizational_unit_id) REFERENCES organizational_units(id)` | 1 → 0..* |
| F06 | `employee_assignments` | `FOREIGN KEY (position_id) REFERENCES positions(id)` | 1 → 0..* |
| F07 | `employee_assignments` | `FOREIGN KEY (user_id) REFERENCES users(id)` | 1 → 0..* |
| F08 | `role_assignments` | `FOREIGN KEY (employee_assignment_id) REFERENCES employee_assignments(id)` | 1 → 0..* |
| F09 | `role_assignments` | `FOREIGN KEY (system_role_id) REFERENCES system_roles(id)` | 1 → 0..* |
| F10 | `role_permissions` | `FOREIGN KEY (permission_id) REFERENCES permissions(id)` | 1 → 0..* |
| F11 | `role_permissions` | `FOREIGN KEY (system_role_id) REFERENCES system_roles(id)` | 1 → 0..* |
| F12 | `form_preset_fields` | `FOREIGN KEY (preset_code) REFERENCES form_presets(code)` | 1 → 0..* |
| F13 | `form_templates` | `FOREIGN KEY (created_by_assignment_id) REFERENCES employee_assignments(id)` | 1 → 0..* |
| F14 | `form_templates` | `FOREIGN KEY (id, version) REFERENCES form_template_revisions(form_template_id, version) DEFERRABLE INITIALLY DEFERRED` | 1 → 0..1 |
| F15 | `form_templates` | `FOREIGN KEY (reviewer_assignment_id) REFERENCES employee_assignments(id)` | 0..1 → 0..* |
| F16 | `form_templates` | `FOREIGN KEY (target_organizational_unit_id) REFERENCES organizational_units(id)` | 1 → 0..* |
| F17 | `form_template_revisions` | `FOREIGN KEY (form_template_id) REFERENCES form_templates(id)` | 1 → 0..* |
| F18 | `form_template_working_drafts` | `FOREIGN KEY (author_assignment_id) REFERENCES employee_assignments(id)` | 1 → 0..* |
| F19 | `form_template_working_drafts` | `FOREIGN KEY (form_template_id) REFERENCES form_templates(id)` | 1 → 0..1 |
| F20 | `form_template_working_drafts` | `FOREIGN KEY (form_template_id, version) REFERENCES form_template_revisions(form_template_id, version)` | 1 → 0..1 |
| F21 | `form_fields` | `FOREIGN KEY (form_template_id, template_version) REFERENCES form_template_revisions(form_template_id, version)` | 1 → 0..* |
| F22 | `workflows` | `FOREIGN KEY (form_template_id, template_version) REFERENCES form_template_revisions(form_template_id, version)` | 1 → 0..* |
| F23 | `workflow_steps` | `FOREIGN KEY (escalation_assignment_id) REFERENCES employee_assignments(id)` | 0..1 → 0..* |
| F24 | `workflow_steps` | `FOREIGN KEY (workflow_id) REFERENCES workflows(id)` | 1 → 0..* |
| F25 | `requests` | `FOREIGN KEY (form_template_id, template_version) REFERENCES form_template_revisions(form_template_id, version)` | 1 → 0..* |
| F26 | `requests` | `FOREIGN KEY (requester_assignment_id) REFERENCES employee_assignments(id)` | 1 → 0..* |
| F27 | `requests` | `FOREIGN KEY (workflow_id, form_template_id, template_version) REFERENCES workflows(id, form_template_id, template_version)` | 0..1 → 0..* |
| F28 | `request_submissions` | `FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE` | 1 → 0..* |
| F29 | `request_attachments` | `FOREIGN KEY (request_id) REFERENCES requests(id)` | 1 → 0..* |
| F30 | `request_attachments` | `FOREIGN KEY (uploaded_by_assignment_id) REFERENCES employee_assignments(id)` | 1 → 0..* |
| F31 | `submission_attachments` | `FOREIGN KEY (request_id, attachment_id) REFERENCES request_attachments(request_id, id)` | 1 → 0..* |
| F32 | `submission_attachments` | `FOREIGN KEY (request_id, round) REFERENCES request_submissions(request_id, round)` | 1 → 0..* |
| F33 | `request_comments` | `FOREIGN KEY (author_id) REFERENCES employee_assignments(id)` | 1 → 0..* |
| F34 | `request_comments` | `FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE` | 1 → 0..* |
| F35 | `workflow_step_runs` | `FOREIGN KEY (request_id, round) REFERENCES request_submissions(request_id, round)` | 1 → 0..* |
| F36 | `workflow_step_runs` | `FOREIGN KEY (request_id, workflow_id) REFERENCES requests(id, workflow_id)` | 1 → 0..* |
| F37 | `workflow_step_runs` | `FOREIGN KEY (workflow_step_id, workflow_id) REFERENCES workflow_steps(id, workflow_id)` | 1 → 0..* |
| F38 | `approval_delegations` | `FOREIGN KEY (delegate_id) REFERENCES employee_assignments(id)` | 1 → 0..* |
| F39 | `approval_delegations` | `FOREIGN KEY (owner_id) REFERENCES employee_assignments(id)` | 1 → 0..* |
| F40 | `approval_tasks` | `FOREIGN KEY (actor_assignment_id) REFERENCES employee_assignments(id)` | 0..1 → 0..* |
| F41 | `approval_tasks` | `FOREIGN KEY (assignee_assignment_id, assignee_user_id) REFERENCES employee_assignments(id, user_id)` | 1 → 0..* |
| F42 | `approval_tasks` | `FOREIGN KEY (delegation_id) REFERENCES approval_delegations(id)` | 0..1 → 0..* |
| F43 | `approval_tasks` | `FOREIGN KEY (step_run_id, request_id) REFERENCES workflow_step_runs(id, request_id)` | 1 → 0..* |
| F44 | `notifications` | `FOREIGN KEY (approval_task_id, request_id) REFERENCES approval_tasks(id, request_id)` | 0..1 → 0..* |
| F45 | `notifications` | `FOREIGN KEY (recipient_assignment_id) REFERENCES employee_assignments(id)` | 1 → 0..* |
| F46 | `notifications` | `FOREIGN KEY (request_id) REFERENCES requests(id)` | 1 → 0..* |
| F47 | `audit_logs` | `FOREIGN KEY (actor_assignment_id) REFERENCES employee_assignments(id)` | 1 → 0..* |
| F48 | `audit_logs` | `FOREIGN KEY (approval_task_id) REFERENCES approval_tasks(id)` | 0..1 → 0..1 |
| F49 | `audit_logs` | `FOREIGN KEY (form_template_id) REFERENCES form_templates(id)` | 0..1 → 0..* |
| F50 | `audit_logs` | `FOREIGN KEY (request_id) REFERENCES requests(id)` | 0..1 → 0..* |
| F51 | `audit_logs` | `FOREIGN KEY (workflow_id) REFERENCES workflows(id)` | 0..1 → 0..* |
| F52 | form_favorites | user_id → users(id) | 1 → 0..* |
| F53 | form_favorites | template_id → form_templates(id) | 1 → 0..* |
| F54 | ai_usage_logs | assignment_id → employee_assignments(id) | 1 → 0..* |
| F55 | ai_feedback | user_id → users(id) | 1 → 0..* |
| F56 | user_avatars | user_id → users(id) | 1 → 0..1 |
| F57 | request_attachments | (checksum, size_bytes) → attachment_blobs(checksum, size_bytes) | 1 → 0..* |

## Lưu trữ tệp trong PostgreSQL

Mỗi tài khoản có tối đa một ảnh WebP 320 × 320 trong `user_avatars`. Bảng `workplace_settings` lưu cấu hình hạn mức chung và thời gian rà soát, không có khóa ngoại.

Mỗi lần đính kèm tạo một bản ghi `request_attachments` riêng, giữ tên gốc, loại tệp, người tải lên và đơn sở hữu. Tệp trùng nội dung dùng chung một hàng trong `attachment_blobs`. PostgreSQL kiểm tra SHA-256 và kích thước của dữ liệu nhị phân. Các lần nộp đơn vẫn liên kết qua `submission_attachments`. Quyền tải dựa trên đơn, lần nộp và nhiệm vụ được phép xem.

## Thống kê và AI

```mermaid
erDiagram
 users ||--o{ form_favorites : "F52"
 form_templates ||--o{ form_favorites : "F53"
 users ||..o{ ai_feedback : "F55"
 employee_assignments ||..o{ ai_usage_logs : "F54"
 form_favorites {
   uuid user_id PK,FK
   uuid template_id PK,FK
 }
 ai_usage_logs {
   uuid id PK
   uuid assignment_id FK
   string feature
   string model
   string status
   timestamptz started
   int input
   int output
   int total
   int duration
   float cost
 }
 ai_policies {
   int id PK
   jsonb settings
   int revision
 }
```

Quy tắc và ngoại lệ theo vai trò hoặc người dùng nằm trong settings. Hệ thống tính hạn mức từ nhật ký, tính lượt biểu mẫu theo lần gửi đầu và ghi lịch sử cấu hình vào audit_logs.

## Chỉ mục duy nhất có điều kiện (U*)

- `notifications (request_id, recipient_assignment_id, type) WHERE (approval_task_id IS NULL)`
- `workflow_step_runs (request_id) WHERE (status = ANY (ARRAY['RUNNING'::step_run_status, 'BLOCKED'::step_run_status]))`
- `workflows (form_template_id) WHERE (status = 'ACTIVE'::workflow_status)`
