# F-03 · Dữ liệu kiểm thử nhân sự và phân quyền

Bộ dữ liệu tổng hợp cho 25 ca US-06 đến US-08, dùng riêng trên PostgreSQL 127.0.0.1:5434/apro_ciood_qa_f03. Không lấy người dùng, mật khẩu hoặc hồ sơ từ DB apro.

## Thiết lập và kiểm tra

Chạy trong Apro/backend với PostgreSQL đang hoạt động, .env trỏ đến apro trên cùng máy và Prisma Client đã biên dịch ở dist/generated/prisma. Nếu máy mới chưa có client, chạy npx prisma generate và npm run build trước.

```powershell
npm run db:f03:setup
npm run db:f03:verify
```

Setup tạo DB từ template0 nếu chưa có, deploy migration và nạp dữ liệu trong một giao dịch. Chạy lại trên bộ đã nạp chỉ đối chiếu dữ liệu sau bước migrate. Không reset. Nếu dữ liệu sai khác, kiểm tra ca nào chưa hoàn tác. Verify kiểm tra migration, dữ liệu, mật khẩu và 5 kiểm tra nền qua Jest. Không tính chúng vào kết quả 25 ca.

## Cách dùng

- Dùng cấu hình test/jest-f03.cjs. Tệp test/f03-env.cjs chỉ chấp nhận đúng DB QA F-03. Mỗi tài khoản dùng địa chỉ qa.f03.<bí danh>@example.com, biến mật khẩu F03_<BÍ DANH VIẾT HOA>_PASSWORD trong .env.test.f03. Không đưa tệp này vào Git, báo cáo hay log.
- test/f03-data.cjs cung cấp email(key), passwordKey(key), id, T, H và caseData('TC-US-08-03'). Hàm caseData trả về actorUserId, actorAssignmentId và refs đã đổi thành UUID. Đặt X-Employee-Assignment-Id theo đúng phân công đang xét. Cột tác nhân là phân công bắt đầu, đổi phiên theo từng bước trong Excel.
- Dùng dữ liệu độc lập từng ca. Sau ca có ghi, hoàn tác hoặc dọn đúng dữ liệu vừa tạo, thu hồi phiên thử và kiểm tra lại trước ca kế tiếp. Đặc biệt chú ý single, candidate, transfer, revoke và both. Không dùng setup để xóa dữ liệu.
- Các mốc T và H là 08:00 và 12:00 ngày 19/12/2026 giờ Việt Nam. Cố định đồng hồ ứng dụng cùng lúc tạo phiên cho ca biên. Kiểm tra từ T đến trước H. Ca trùng lịch dùng 11:00–13:00 cùng ngày. Không đổi đồng hồ hệ điều hành.
- TC-US-07-07 dùng PATCH /employee-assignments/:employeeAssignmentId/role-assignments/:roleAssignmentId/revoke theo controller hiện tại. Excel đang ghi POST. Với TC-US-07-08, kiểm tra liên kết còn lại sau từng lần thu hồi.

## Dữ liệu nền

16 tài khoản, 18 phân công, 4 chức danh, 4 đơn vị và 13 liên kết vai trò. C là công ty, A và B là hai phòng ngang cấp, A1 là nhóm con của A. dual có USER_VIEW tại phân công chính và ORGANIZATION_VIEW tại kiêm nhiệm. window có kiêm nhiệm giới hạn thời gian. empty chưa có phân công. moved có vị trí old đã kết thúc. timed nhận quyền trong khoảng T đến trước H. revoke có một nguồn quyền, both có hai nguồn độc lập.

| Hồ sơ | Chủ | Giao cho | Mục đích |
|---|---|---|---|
| X · YC-FA030901 | ownera | manager | Việc đang chờ và ràng buộc điều chuyển |
| Z · YC-FA030902 | ownera | peer | Cùng phòng A nhưng manager không được giao. Quản lý chỉ được xem nhiệm vụ của X. |
| Y · YC-FA030903 | ownerb | bossb | Ngoài phòng A, có f03-y.txt gắn với vòng gửi 1 |

Mỗi hồ sơ có một mẫu V1, một quy trình đang hoạt động, một vòng gửi, một bước đang chạy và một nhiệm vụ chờ. Ba người duyệt được cấp theo đơn vị. Chưa có lịch ủy quyền, phiên đăng nhập hay OTP.

## Ánh xạ từng ca

| Mã | Tên | Tác nhân | Tham chiếu |
|---|---|---|---|
| TC-US-06-01 | Đổi phân công trên giao diện | dual | A = assignment.dual, B = assignment.dualB |
| TC-US-06-02 | Thêm kiêm nhiệm khác phòng | admin | U = user.single, A = assignment.single, B = unit.B, job = position.lead |
| TC-US-06-03 | Tạo thêm phân công chính | admin | U = user.single, A = assignment.single, B = unit.B, job = position.lead |
| TC-US-06-04 | Kiêm nhiệm trùng vị trí chính | admin | U = user.single, A = unit.A, job = position.staff |
| TC-US-06-05 | Hiệu lực kiêm nhiệm theo thời gian | window | A = assignment.window, B = assignment.windowB |
| TC-US-06-06 | Tạo kiêm nhiệm khi chưa có vị trí chính | admin | U = user.empty, B = unit.B, job = position.lead |
| TC-US-06-07 | Điều chuyển chính sang phòng mới | admin | A = assignment.transfer, B = unit.B, job = position.lead |
| TC-US-06-08 | Dùng phân công cũ sau điều chuyển | moved | A = assignment.old, B = assignment.moved, form = form.Y |
| TC-US-06-09 | Điều chuyển còn nhiệm vụ phụ thuộc | admin | A = assignment.manager, B = unit.B, job = position.lead, task = task.X |
| TC-US-06-10 | Tra cứu lịch sử sau điều chuyển | admin | U = user.moved, A = assignment.old, B = assignment.moved |
| TC-US-07-01 | Cấp quyền cho phân công cụ thể | admin | A = assignment.candidate, R = role.F03_ORG1 |
| TC-US-07-02 | Quyền bắt đầu đúng validFrom | timed | A = assignment.timed, L = grant.timed |
| TC-US-07-03 | Cấp trùng thời hạn | admin | A = assignment.timed, L = grant.timed, R = role.F03_ORG1 |
| TC-US-07-04 | Khoảng hiệu lực rỗng | admin | A = assignment.candidate, R = role.F03_ORG1 |
| TC-US-07-05 | Tự cấp vai trò khi thiếu quyền | candidate | A = assignment.candidate, R = role.F03_ORG1 |
| TC-US-07-06 | Trước hiệu lực và tại lúc hết quyền | timed | A = assignment.timed, L = grant.timed |
| TC-US-07-07 | Thu hồi quyền đang dùng | admin | A = assignment.revoke, L = grant.revoke |
| TC-US-07-08 | Thu hồi một trong hai nguồn quyền | admin | A = assignment.both, L1 = grant.first, L2 = grant.second |
| TC-US-08-01 | Đọc hồ sơ được giao trong phòng | manager | X = request.X, task = task.X |
| TC-US-08-02 | Quyền được kế thừa xuống nhánh con | manager | A = unit.A, A1 = unit.A1, B = unit.B |
| TC-US-08-03 | Chặn xem hồ sơ cùng phòng không được giao | manager | Z = request.Z, assigned = task.X, other = task.Z |
| TC-US-08-04 | Thay mã hồ sơ sang phòng khác | manager | X = request.X, Y = request.Y |
| TC-US-08-05 | Gửi mã phân công của người khác | ownera | B = assignment.ownerb, Y = request.Y |
| TC-US-08-06 | Thiếu ngữ cảnh phân công | ownera | X = request.X |
| TC-US-08-07 | Tải tệp ngoài phòng | manager | Y = request.Y, F = file.F |
