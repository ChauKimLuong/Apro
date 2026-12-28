# TÀI LIỆU THIẾT KẾ PHẦN MỀM (SDD)

**Đề tài:** Nền tảng cấu hình, vận hành và giám sát quy trình phê duyệt nội bộ cho doanh nghiệp (ORVA)

**SVTH:** Châu Kim Lương – 23110259; Đặng Công Quân – 23110291. **GVHD:** TS. Mai Anh Thơ.

**Baseline:** 12/12/2026; repository Apro, HEAD `6bb86bf` và working tree tại ngày rà soát. Yêu cầu là mục tiêu nghiệm thu, không phải kết quả kiểm thử. Mẫu 4B cần được GVHD xác nhận.

## 1. Kiến trúc và nguyên tắc
ORVA sử dụng client-server và backend nguyên khối chia mô-đun nghiệp vụ. Next.js App Router/React 19/TypeScript phục vụ giao diện và route proxy; NestJS 11/Node.js 24 thực hiện nghiệp vụ và kiểm soát truy cập; Prisma ORM 7 quản lý truy vấn và giao dịch PostgreSQL 17. Các phiên bản là baseline công nghệ của đề tài; khi nghiệm thu lưu kết quả package-lock, Node và image tương ứng. Tách định nghĩa (FormTemplateRevision, Workflow, WorkflowStep) và thực thi (Request, RequestSubmission, WorkflowStepRun, ApprovalTask). Không cần microservices hay BPMN engine tổng quát.

## 2. Sơ đồ thiết kế

Các sơ đồ D-01 đến D-07 phản ánh mô hình kiểm tra từ source hiện tại; D-08 mô tả vòng đời cấu hình có phần mô phỏng là yêu cầu cần nghiệm thu. Mã Mermaid ở thư mục diagrams cho phép sửa và xuất PNG/SVG. ERD D-03 là lõi; từ điển đầy đủ và ERD bổ sung từ các quan hệ Prisma trong diagrams/ERD_*.mmd. Các PNG tóm tắt, bản nguồn chứa nhánh và quan hệ đầy đủ.

### D-01 – Ngữ cảnh

```mermaid
flowchart LR
 NV["Nhân viên"] -->|Lập/gửi, theo dõi| ORVA["ORVA"]
 PD["Người phê duyệt"] -->|Quyết định, hộp việc| ORVA
 QT["Quản trị viên"] -->|Tổ chức, quyền, cấu hình| ORVA
 LD["Lãnh đạo"] -->|Giám sát, báo cáo| ORVA
 ORVA -->|Kết quả và thông báo trong ứng dụng| NV
 ORVA -->|Nhiệm vụ, SLA| PD
 ORVA -->|KPI và lịch sử| LD
 ORVA -->|Khôi phục tài khoản| SMTP["SMTP/Mailpit thử nghiệm"]
```

![D-01 (hình tóm tắt)](diagrams/D-01.png)

*D-01. Ngữ cảnh của ORVA.*

### D-02 – Thành phần

```mermaid
flowchart TB
 B["Trình duyệt"] --> F["Next.js App Router / React"]
 F --> P["Route handler /api/[...path]"]
 P -->|HTTP JSON, cookie, assignment header| N["NestJS controllers / guard / DTO"]
 N --> A["Auth / Authorization"]
 N --> O["Users / Organization"]
 N --> T["FormTemplates / Workflows"]
 N --> R["Requests / Attachments"]
 R --> W["WorkflowExecution / ApprovalInbox"]
 S["ApprovalDeadlinesScheduler (60 s)"] --> W
 W --> L["Notifications / AuditLog"]
 A --> DB["Prisma / DatabaseService"]
 O --> DB
 T --> DB
 R --> DB
 W --> DB
 L --> DB
 DB --> PG[(PostgreSQL 17)]
```

![D-02 (hình tóm tắt)](diagrams/D-02.png)

*D-02. Thành phần của ORVA.*

### D-03 – ERD lõi định nghĩa và thực thi

```mermaid
erDiagram
 USER ||--o{ EMPLOYEE_ASSIGNMENT : has
 ORGANIZATIONAL_UNIT ||--o{ EMPLOYEE_ASSIGNMENT : contains
 POSITION ||--o{ EMPLOYEE_ASSIGNMENT : assigns
 EMPLOYEE_ASSIGNMENT ||--o{ ROLE_ASSIGNMENT : receives
 SYSTEM_ROLE ||--o{ ROLE_ASSIGNMENT : grants
 SYSTEM_ROLE ||--o{ ROLE_PERMISSION : maps
 PERMISSION ||--o{ ROLE_PERMISSION : maps
 FORM_TEMPLATE ||--|{ FORM_TEMPLATE_REVISION : versions
 FORM_TEMPLATE_REVISION ||--o{ FORM_FIELD : defines
 FORM_TEMPLATE_REVISION ||--o{ WORKFLOW : configures
 WORKFLOW ||--o{ WORKFLOW_STEP : defines
 FORM_TEMPLATE_REVISION ||--o{ REQUEST : snapshots
 WORKFLOW o|--o{ REQUEST : pins
 EMPLOYEE_ASSIGNMENT ||--o{ REQUEST : submits
 REQUEST ||--o{ REQUEST_SUBMISSION : rounds
 REQUEST_SUBMISSION ||--o{ WORKFLOW_STEP_RUN : executes
 WORKFLOW_STEP ||--o{ WORKFLOW_STEP_RUN : definition
 WORKFLOW_STEP_RUN ||--o{ APPROVAL_TASK : creates
 EMPLOYEE_ASSIGNMENT ||--o{ APPROVAL_TASK : assigned
 APPROVAL_TASK o|--o| AUDIT_LOG : decision
 REQUEST ||--o{ REQUEST_ATTACHMENT : files
 REQUEST_ATTACHMENT ||--o{ SUBMISSION_ATTACHMENT : referenced
 REQUEST_SUBMISSION ||--o{ SUBMISSION_ATTACHMENT : snapshots
 REQUEST ||--o{ NOTIFICATION : events
```

![D-03 (hình tóm tắt)](diagrams/D-03.png)

*D-03. ERD lõi định nghĩa và thực thi của ORVA.*

### D-04 – Tuần tự gửi hồ sơ

```mermaid
sequenceDiagram
 actor U as Nhân viên
 participant F as Next.js /api
 participant R as RequestsController / Service
 participant Rep as RequestsRepository
 participant E as WorkflowExecutionService
 participant DB as PostgreSQL
 U->>F: Gửi hồ sơ
 F->>R: POST /requests/:id/submit
 R->>Rep: Xác thực và gửi
 Rep->>DB: Giao dịch, khóa hồ sơ, kiểm tra trạng thái
 Rep->>DB: Chọn revision/workflow và lưu submission
 Rep->>E: startFirstStep(tx, input)
 E->>DB: Resolve người duyệt đủ quyền
 alt Có ứng viên hợp lệ
 E->>DB: RUNNING + tasks + notification
 else Không đủ ứng viên
 E->>DB: BLOCKED + blockedReason
 end
 Rep->>DB: Commit
 R-->>F: Kết quả và tiến trình
 F-->>U: Hiển thị trạng thái
```

![D-04 (hình tóm tắt)](diagrams/D-04.png)

*D-04. Tuần tự gửi hồ sơ của ORVA.*

### D-05 – Tuần tự xử lý quyết định

```mermaid
sequenceDiagram
 actor A as Người duyệt
 participant F as Next.js /api
 participant C as ApprovalInboxController / Service
 participant R as ApprovalInboxRepository
 participant E as WorkflowExecutionService
 participant DB as PostgreSQL
 A->>F: Approve / Reject / Request revision
 F->>C: POST /approval-tasks/:taskId/...
 C->>R: decide
 R->>DB: BEGIN; SELECT request FOR UPDATE
 R->>DB: Kiểm tra lại quyền, vòng và trạng thái
 alt Retry trùng nội dung
 R-->>C: Trả kết quả cũ
 else Task không còn hợp lệ
 R-->>C: Từ chối / xung đột
 else Task PENDING hợp lệ
 R->>DB: UPDATE WHERE status=PENDING
 R->>DB: INSERT AuditLog (approvalTaskId unique)
 R->>E: Tổng hợp ALL/ANY hoặc yêu cầu bổ sung
 E->>DB: Cập nhật step/request, đóng task dư; mở bước tiếp
 R->>DB: COMMIT
 end
 C-->>F: Kết quả
 F-->>A: Cập nhật hộp việc
```

![D-05 (hình tóm tắt)](diagrams/D-05.png)

*D-05. Tuần tự xử lý quyết định của ORVA.*

### D-06 – Triển khai hiện tại (local)

```mermaid
flowchart LR
 U["Trình duyệt"] -->|HTTP| F["Next.js process / frontend"]
 F -->|APRO_API_URL; mặc định 127.0.0.1:3005| B["NestJS process / backend"]
 subgraph Docker Compose
 D[("db: postgres:17-alpine")]
 M["mailpit: SMTP test"]
 V[("postgres_data volume")]
 D --- V
 end
 B -->|127.0.0.1:5434 mặc định| D
 B -->|SMTP khôi phục tài khoản| M
```

![D-06 (hình tóm tắt)](diagrams/D-06.png)

*D-06. Triển khai hiện tại (local) của ORVA.*

### D-07 – Trạng thái hồ sơ

```mermaid
stateDiagram-v2
 [*] --> DRAFT
 DRAFT --> PENDING: gửi lần đầu
 PENDING --> NEEDS_REVISION: yêu cầu bổ sung
 NEEDS_REVISION --> PENDING: gửi lại / tăng round
 PENDING --> APPROVED: hết bước cần duyệt
 PENDING --> REJECTED: bước bị từ chối
 DRAFT --> CANCELLED: hủy nếu được phép
 PENDING --> CANCELLED: hủy nếu được phép
 APPROVED --> [*]
 REJECTED --> [*]
 CANCELLED --> [*]
```

*D-07. Trạng thái hồ sơ của ORVA.*

### D-08 – Vòng đời cấu hình

```mermaid
flowchart TD
 A["Thiết kế biểu mẫu DRAFT"] --> B["PENDING_REVIEW"]
 B -->|Trả| C["RETURNED"] --> A
 B -->|Chấp thuận / ban hành| D["ACTIVE revision v1"]
 D --> E["Workflow DRAFT: bước, người duyệt, điều kiện, SLA"]
 E --> F["Kiểm tra cấu hình; mô phỏng (nghiệm thu)"]
 F -->|Hợp lệ và đủ quyền| G["Workflow ACTIVE v1"]
 G --> H["Hồ sơ mới chốt revision/workflow"]
 G --> I["Tạo workflow DRAFT v2"]
 I --> F
 D --> J["Working draft revision v2"]
 J --> B
 D -->|Vô hiệu| K["INACTIVE"]
 K -->|Tái kích hoạt| D
```

*D-08. Vòng đời cấu hình của ORVA.*


## 3. Thiết kế dữ liệu

Khóa chính UUID trừ khóa ghép và các khóa tự nhiên được mô tả trong từ điển. Revision biểu mẫu dùng (formTemplateId, version); Workflow dùng id và unique (formTemplateId, templateVersion, version); Request tham chiếu revision và workflow qua khóa ngoại ghép để ngăn ghép sai mẫu/phiên bản. Submission khóa (requestId, round). StepRun unique (requestId, round, workflowStepId); Task unique (stepRunId, assigneeUserId); AuditLog.approvalTaskId unique. Mọi quyết định hợp lệ tối đa 1/task. Notification unique task/type/recipient. Tệp lưu bytes trong DB, snapshot thành quan hệ SubmissionAttachment; archivedAt không làm mất tệp vòng cũ. AuthSession lưu tokenHash, PasswordResetCode lưu codeHash.

### 3.1 Cấu trúc JSON
| Thuộc tính | Cấu trúc / ý nghĩa | Kiểm tra |
| --- | --- | --- |
| Request.formData, RequestSubmission.formData | JSONB, bản lưu dữ liệu; snapshot có values (map theo field key), computed.leaveDays nếu áp dụng | kiểm tra theo FormField revision; khi gửi lại dùng values của submission mới |
| WorkflowStep.conditions | null hoặc mảng {fieldKey, operator, value}; operator EQ,NE,GT,GTE,LT,LTE,IN,BETWEEN | fieldKey thuộc revision; số/ngày cho so sánh thứ tự; BETWEEN số với min≤max; IN tập giá trị hợp lệ; bước đầu null |
| WorkflowStep.approverRules | mảng rule có type DIRECT_MANAGER, MANAGER_LEVEL (level), ASSIGNMENT (assignmentId), POSITION (positionId), ROLE (roleId) | đúng định danh, người nhận đủ điều kiện khi resolve |
| FormTemplateRevision.leaveDaysConfig | JSONB tùy chọn; cấu hình tính ngày nghỉ theo trường ngày; khác với SLA | dùng parser common/forms/leave-days |
| AuditLog.details | JSONB tùy chọn, metadata sự kiện | không lưu secret, xác định actor và thời điểm qua cột riêng |

### 3.2 Ma trận trạng thái và đồng thời
| Đối tượng | Trạng thái | Điều kiện chuyển |
| --- | --- | --- |
| Request | DRAFT, PENDING, NEEDS_REVISION, APPROVED, REJECTED, CANCELLED | xem D-07; đối tượng và trạng thái được kiểm tra ở repository |
| WorkflowStepRun | RUNNING, BLOCKED, SKIPPED, APPROVED, REVISION_REQUESTED, REJECTED, CANCELLED | điều kiện sai SKIPPED; thiếu ứng viên BLOCKED; RUNNING chờ quyết định; trạng thái kết thúc không tạo thêm quyết định |
| ApprovalTask | PENDING, APPROVED, REJECTED, REVISION_REQUESTED, CANCELLED | chỉ PENDING được quyết định; task dư đóng khi hoàn tất bước/vòng |
| Workflow | DRAFT, ACTIVE, INACTIVE | kích hoạt phiên bản hợp lệ; không ghi đè bước đã được sử dụng |
| FormTemplate | DRAFT, PENDING_REVIEW, RETURNED, ACTIVE, INACTIVE | thẩm định/ban hành theo quyền; working draft có trạng thái riêng |

Bộ xử lý quyết định dùng giao dịch ReadCommitted, khóa hàng requests bằng SELECT FOR UPDATE, kiểm tra lại scope và trạng thái, updateMany WHERE status=PENDING, ghi audit, tổng hợp, mở bước và commit. Retry đồng nhất có thể trả kết quả đã có; nếu nội dung khác hoặc vòng không còn hợp lệ thì từ chối. Giao dịch bị lỗi phải rollback. AuditLog lưu sự kiện; bình luận quyết định nằm trên ApprovalTask. Audit bất biến trong phạm vi API, không tuyên bố không thể chỉnh trực tiếp DB bởi quản trị hệ thống.

## 4. Thiết kế giao diện API
Giao diện gọi Next.js route /api/[...path] chuyển tiếp HTTP tới backend, mang cookie và x-employee-assignment-id; backend kiểm tra session, scope và DTO. Proxy không cache response, timeout 15 giây, giới hạn body 11 MiB; không thay thế xác thực backend. Thành công/ lỗi có status HTTP và nội dung JSON; 401 khi chưa xác thực, 403 khi thiếu quyền, 404 khi không tồn tại/không thể truy cập, 409 khi trạng thái xung đột; mã cụ thể cần theo controller/service, không hardcode toàn bộ lỗi.

| Mô-đun | API đại diện (backend; frontend tiền tố /api) | Story |
| --- | --- | --- |
| Auth | POST /auth/login, /auth/logout, /auth/forgot-password, /auth/reset-password, /auth/password; GET /auth/me | US-01–03 |
| Tổ chức | /organization/units, /organization/chart, /organization/positions | US-04–05 |
| Nhân sự/quyền | /users, /employees, /employee-assignments, /system-roles | US-02,06–08 |
| Mẫu | /form-templates, /form-templates/drafts/:id, /form-templates/:id/review, /form-templates/manage/:id/working-draft | US-09–13 |
| Quy trình | /workflows, /workflows/:workflowId/steps, /workflows/:workflowId/activate, /workflows/:workflowId/drafts | US-14–19 |
| Hồ sơ | /requests, POST /requests/:requestId/submit, PATCH /requests/:requestId/cancel, /requests/:requestId/submissions/:round | US-20–23,27 |
| Quyết định | GET /approval-tasks/inbox, POST /approval-tasks/:taskId/approve, /reject, /request-revision | US-24–26,28–29 |
| Tài liệu | POST /requests/:requestId/attachments; GET /requests/:requestId/submissions/:round/attachments/:attachmentId | US-22 |
| Thông báo | GET /notifications, PATCH /notifications/:notificationId/read | US-32–34 |
| Theo dõi | /requests/:requestId/progress, /requests/:requestId/audit-logs; /approval-tasks/inbox | US-35–36 |
| Chưa xác nhận | API ủy quyền/chuyển giao task, trao đổi độc lập, báo cáo tập trung và export CSV | US-30–31,37–39 |

Mô-đun báo cáo/ủy quyền có thành phần giao diện ở frontend; không đồng nhất route giao diện với API hoạt động. Không lấy API điều chuyển EmployeeAssignment làm API chuyển giao ApprovalTask.

## 5. Quyết định kiến trúc và đánh đổi
| Mã ADR | Chọn | Phương án cân nhắc | Lý do và đánh đổi |
| --- | --- | --- | --- |
| ADR-01 | Modular monolith | Microservices | Nhóm 2 thành viên; giảm vận hành, giao dịch liên mô-đun đơn giản; đổi lại scale riêng khó hơn. |
| ADR-02 | Next.js App Router và proxy | SPA Vite gọi API trực tiếp | App Router, route/layout, cùng origin cho cookie; thêm một hop và giới hạn proxy. |
| ADR-03 | NestJS/TypeScript | Express thuần, Spring Boot | Mô-đun, DI, guard, DTO; dùng chung hệ sinh thái TS; cần kỷ luật bảo vệ event loop. |
| ADR-04 | PostgreSQL/Prisma | MongoDB, SQL viết tay | Quan hệ và composite FK, transaction; JSONB cho cấu hình động; cần kiểm tra JSON ở ứng dụng, migration phức tạp hơn. |
| ADR-05 | Step engine tuần tự, người duyệt song song | BPMN engine tổng quát | Phạm vi rõ, dễ kiểm thử; không hỗ trợ sub-process hoặc mọi kiểu gateway. |
| ADR-06 | Version immutable sau ban hành | Sửa trực tiếp phiên bản | Giữ lịch sử và tái dựng; tăng dữ liệu revision và xử lý tương thích. |
| ADR-07 | Khóa hồ sơ + update có điều kiện + unique | Chỉ kiểm tra UI hoặc optimistic check đơn lẻ | Bảo vệ cả tổng hợp đa task; khóa tuần tự theo hồ sơ có thể tăng độ trễ khi tranh chấp. |
| ADR-08 | Phiên cookie, token hash | JWT dài hạn | Thu hồi phía server, kiểm soát assignment; thêm truy vấn session; cookie cần cấu hình bảo mật. |
| ADR-09 | Scheduler 60s trong backend | Queue/worker độc lập | Đủ cho MVP, giảm thành phần; cần DB dedupe và đo trễ, tải lớn cần worker. |
| ADR-10 | Docker Compose DB + Mailpit local | Kubernetes/managed services | Môi trường thử nghiệm lặp lại; staging công khai còn cần cấu hình và minh chứng riêng. |

Các ADR là giải thích lựa chọn baseline, không giả lập ngày quyết định hoặc phê duyệt. Mỗi thay đổi thực tế sau baseline ghi: ngày, ADR/US/BR bị ảnh hưởng, trước/sau, lý do, commit, kiểm thử hồi quy, người xác nhận (điền theo báo cáo tiến độ).

## 6. Đối chiếu sơ đồ với mã nguồn
| Sơ đồ | Điểm đối chiếu có thể mở trực tiếp |
| --- | --- |
| D-01 | frontend/app/(workspace)/{dashboard,requests,inbox,forms,workflows,organization,people,roles,notifications}/page.tsx; backend/src/auth; backend/src/mail |
| D-02 | frontend/app/api/[...path]/route.ts; backend/src/app.module.ts; backend/src/requests/requests.module.ts; backend/src/workflow-execution; backend/src/database/database.service.ts |
| D-03 | backend/prisma/models/{auth,authorization,organization,forms,workflows,requests,workflow-execution,notification,audit}.prisma; backend/prisma/migrations |
| D-04 | backend/src/requests/requests.controller.ts, requests.service.ts, requests.repository.ts; backend/src/workflow-execution/workflow-execution.service.ts, workflow-approver-resolver.ts |
| D-05 | backend/src/workflow-execution/approval-inbox.controller.ts, approval-inbox.repository.ts; backend/src/database/lock-request.ts; workflow-execution.service.ts |
| D-06 | backend/compose.yaml; frontend/next.config.ts; frontend/app/api/[...path]/route.ts; backend/src/main.ts; frontend/Dockerfile |
| D-07 | backend/prisma/models/requests.prisma; backend/src/requests/requests.repository.ts; backend/src/workflow-execution/workflow-execution.service.ts |
| D-08 | backend/src/form-templates/form-templates.controller.ts; backend/src/workflows/workflows.controller.ts; frontend/features/workflows/components/workflow-canvas.tsx; kiểm thử mô phỏng US-18 |

Đối chiếu 5 điểm trước bảo vệ: (1) proxy chuyển cookie và assignment; (2) khóa revision ghép Request/Workflow; (3) request row lock + unique audit; (4) engine bỏ bước sai điều kiện và tổng hợp ALL/ANY; (5) scheduler 60s và Compose đúng service. Chọn ngẫu nhiên 5 chi tiết trên phiên bản nộp, ghi pass/fail, commit, vị trí dòng, bằng chứng và người đối chiếu. Mức 5 yêu cầu 5/5; chưa thực hiện đối chiếu hội đồng.

## 7. Khoảng trống và việc cần xác nhận trước nghiệm thu
- F-11: hiện có trang delegations nhưng chưa thấy controller/model backend ủy quyền task; cần đặc tả triển khai riêng. CHECK của migration 20261206010000_record_approval_task_decisions đòi actor_assignment_id = assignee_assignment_id khi có actor; cần thiết kế lại quan hệ actor/assignee và ràng buộc cùng kiểm thử hồi quy trước khi hỗ trợ ủy quyền. Không đưa thực thể giả vào ERD hiện trạng.
- F-08: cần chạy kiểm thử mô phỏng với dữ liệu/giả lập quyết định và đối chiếu cùng engine; chưa xác nhận tương đương.
- F-13: audit và comment quyết định có schema/API; trao đổi độc lập chưa tìm thấy model/API riêng.
- F-14: dashboard/metrics và print có frontend, cần đối chiếu nguồn số liệu thực, export CSV, phân quyền; chưa tuyên bố đạt.
- Triển khai staging, KPI và NFR cần kết quả đo thực tế. Local Compose không phải staging public.
- Chương 4 báo cáo trình bày D-01–D-06, ADR và bảng đối chiếu; Chương 3 lấy phần SRS tóm tắt; Chương 6 dùng mã test.
