# CHƯƠNG 4. THIẾT KẾ HỆ THỐNG

Thiết kế của ORVA tách cấu hình và thực thi, giữ phiên bản đã được hồ sơ sử dụng, đồng thời kiểm soát toàn vẹn khi nhiều người xử lý cùng lúc. Nội dung dưới đây trình bày kiến trúc và sơ đồ tiêu biểu, SDD đầy đủ nằm trong hồ sơ minh chứng.

## 4.1. SƠ ĐỒ NGỮ CẢNH

Bốn tác nhân chính là nhân viên, người phê duyệt, quản trị viên và lãnh đạo. Hệ thống cung cấp giao diện theo quyền và ngữ cảnh phân công, tiếp nhận dữ liệu, quyết định và cấu hình rồi trả lại trạng thái, nhiệm vụ, nhật ký và chỉ số giám sát. Dịch vụ SMTP/Mailpit chỉ phục vụ khôi phục tài khoản, không mở rộng sang thông báo nghiệp vụ email/SMS.

![Hình 4.1](diagrams/D-01.png)

*Hình 4.1. Sơ đồ ngữ cảnh của ORVA.*

## 4.2. KIẾN TRÚC VÀ SƠ ĐỒ THÀNH PHẦN

Hệ thống tổ chức theo client–server, backend modular monolith. Next.js/React hiển thị giao diện và route proxy; NestJS thực hiện kiểm tra phiên, quyền, DTO và nghiệp vụ; Prisma kết nối PostgreSQL. Lớp nghiệp vụ chia mô-đun theo xác thực, tổ chức, nhân sự, biểu mẫu, cấu hình, hồ sơ, engine thực thi và thông báo. Scheduler trong backend kiểm tra mốc SLA theo chu kỳ 60 giây. Thiết kế phù hợp phạm vi một doanh nghiệp, giảm số thành phần vận hành.

![Hình 4.2](diagrams/D-02.png)

*Hình 4.2. Sơ đồ thành phần hệ thống.*

## 4.3. THIẾT KẾ DỮ LIỆU

FormTemplateRevision và Workflow là bản định nghĩa có phiên bản; Request lưu ID bản định nghĩa đã sử dụng. RequestSubmission lưu dữ liệu từng vòng; WorkflowStepRun ghi trạng thái thực thi bước, ApprovalTask ghi từng quyết định. AuditLog nối nhiệm vụ với người thao tác và thời điểm. Ràng buộc FK ghép và unique ngăn hồ sơ sử dụng sai phiên bản, tạo trùng step run và quyết định.

![Hình 4.3](diagrams/D-03.png)

*Hình 4.3. ERD lõi định nghĩa và thực thi.*

ERD chi tiết theo nhóm và từ điển 26 model nằm trong SDD và phụ lục dữ liệu; Hình 4.3 trích các liên kết cốt lõi, không thay thế ERD đầy đủ.

## 4.4. SƠ ĐỒ TUẦN TỰ CỦA LUỒNG CHÍNH

Khi gửi, backend kiểm tra quyền và dữ liệu theo revision, chốt phiên bản quy trình, lưu submission, resolve người duyệt và tạo step run; nếu không tìm được ứng viên thì BLOCKED. Khi nhận quyết định, repository khóa hàng hồ sơ, kiểm tra lại quyền và trạng thái, cập nhật task PENDING, ghi audit và tổng hợp kết quả trong cùng giao dịch. Bước tiếp theo sử dụng dữ liệu của vòng hiện hành; vòng gửi lại giữ phiên bản cũ.

![Hình 4.4](diagrams/D-04.png)

*Hình 4.4. Sơ đồ tuần tự gửi hồ sơ.*

![Hình 4.5](diagrams/D-05.png)

*Hình 4.5. Sơ đồ tuần tự xử lý quyết định (luồng thành công).*

Nhánh retry, xung đột và lỗi rollback được mô tả ở sơ đồ tuần tự đầy đủ trong SDD.

## 4.5. SƠ ĐỒ TRIỂN KHAI

Ở baseline local, frontend và backend hoạt động dưới dạng tiến trình; Compose cung cấp PostgreSQL và Mailpit; dữ liệu DB gắn volume. Môi trường staging công khai là mục tiêu nghiệm thu riêng, không suy diễn từ Compose local.

![Hình 4.6](diagrams/D-06.png)

*Hình 4.6. Sơ đồ triển khai môi trường thử nghiệm hiện tại.*

## 4.6. QUYẾT ĐỊNH THIẾT KẾ VÀ ĐÁNH ĐỔI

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


## 4.7. ĐỐI CHIẾU THIẾT KẾ VỚI MÃ NGUỒN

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



Các nội dung thiết kế chưa hoàn thiện (ủy quyền/chuyển giao nhiệm vụ, mô phỏng đầy đủ, trao đổi độc lập, kết quả báo cáo và export) được theo dõi riêng trong SDD; chỉ ghi nhận hoàn thành sau khi có kết quả chạy thử. Các thay đổi kiến trúc phải ghi vào báo cáo tiến độ và liên kết commit thực tế.
