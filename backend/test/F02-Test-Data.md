# Apro F-02 · Dữ liệu kiểm thử cơ cấu tổ chức

## Môi trường

PostgreSQL tại `127.0.0.1:5434/apro_ciood_qa_f02`, schema public. Chạy trong Apro/backend với PostgreSQL đang hoạt động, các gói npm đã cài và Prisma Client đã biên dịch trong dist/generated/prisma. Trên máy mới cần chuẩn bị cấu hình local, tạo Prisma Client và build backend trước khi nạp.

- `npm run db:f02:setup` tạo DB nếu thiếu, triển khai migration và nạp lần đầu. Chạy lại sẽ kiểm tra dữ liệu có sẵn. Lệnh không đặt lại hoặc ghi đè dữ liệu lệch.
- `npm run db:f02:verify` kiểm tra migration, các dòng dữ liệu nền, mật khẩu, vai trò, liên kết, 52 ánh xạ và năm kiểm tra Jest. Lần thiết lập này có 43/43 migration và 5/5 kiểm tra nền đạt.
- Dùng `test/jest-f02.cjs` cho các tệp kết thúc bằng `.f02-spec.ts`. Cấu hình nạp riêng `.env.test.f02` và từ chối URL trỏ sang DB khác. Mật khẩu là bí mật cục bộ do chương trình sinh, không đưa tệp môi trường vào báo cáo hoặc Git.

## Quy ước sử dụng

Tài khoản đăng nhập có dạng `qa.f02.<key>@example.com`. Dùng `passwordKey(key)` từ f02-data.cjs để lấy tên biến môi trường tương ứng. Gửi cookie phiên và X-Employee-Assignment-Id của tác nhân. admin có SYSTEM_ADMIN, orgview chỉ có ORGANIZATION_VIEW và userview chỉ có USER_VIEW, đều ở phạm vi GLOBAL. Các nhân viên còn lại làm dữ liệu cho thao tác của quản trị viên.

- 12 đơn vị. C → K → P → N và C → K2 → Q → empty/busy. direct thuộc C và có directTeam. off thuộc K và có offTeam, cả hai đang ngừng hoạt động.
- 6 chức danh. staff, lead, manager, director, acting đang hoạt động. off là chức danh ngừng hoạt động.
- 13 người, 14 phân công. newuser chưa có phân công. worker báo cáo cho boss, boss báo cáo cho chief. second là kiêm nhiệm của worker. peer và other chưa có quản lý. locked thuộc tài khoản bị khóa. acting là phân công tạm quyền.
- T = 01/12/2026 09:00:00 giờ Việt Nam. starts bắt đầu tại T, ends kết thúc tại T. Với TC-US-05-17 đến 19, đặt đồng hồ ứng dụng tại T trước khi tạo phiên, phục hồi sau ca. Giữ nguyên đồng hồ máy và DB.
- Mã trong bảng là bí danh. `caseData('TC-US-05-01')` trả refs chứa UUID thật, actorAssignmentId cho phiên, at cho ca thời gian. Trong ca tạo mới, lấy ID sinh ra từ phản hồi. missing là UUID v4 chưa dùng. Với TC-US-04-09 dùng chuỗi abc làm parentId.
- mock dùng dữ liệu giả lập. Riêng TC-US-04-07 đưa hai ID phân công vào cùng đơn vị trong kết quả giả lập. sql dùng SAVEPOINT và ROLLBACK. TC-US-05-27 dùng hai phiên admin độc lập.
- Mỗi ca có thay đổi phải phục hồi dữ liệu khi kết thúc, kể cả khi thất bại. Chạy tuần tự các ca dùng cùng bản ghi, đặc biệt hai ca dùng newuser. Dọn phiên do bài thử tạo. Chạy verify trước và sau đợt kiểm thử. Các câu lệnh thiết lập không dọn dữ liệu thay cho bài thử.

## Đối chiếu 52 ca thiết kế

Đã đối chiếu mã và tên với Test Cases dòng 65–116. Đây là bảng chuẩn bị đầu vào. Chưa ghi kết quả thực thi nghiệp vụ.

| Mã ca | Tên ca | Tác nhân | Dữ liệu |
|---|---|---|---|
| TC-US-04-01 | Tạo nhóm dưới đúng phòng ban | admin | P=unit.direct, C=unit.C |
| TC-US-04-02 | Lưu và tải lại cây bốn cấp | admin | C=unit.C, K=unit.K, P=unit.P |
| TC-US-04-03 | Chuyển nhóm sang phòng khác | admin | P=unit.P, Q=unit.Q, N=unit.N |
| TC-US-04-04 | Đổi tên nhưng giữ nguyên cha | admin | N=unit.N, P=unit.P |
| TC-US-04-05 | Bỏ liên kết cha bằng null | admin | P=unit.P, K=unit.K, N=unit.N |
| TC-US-04-06 | Dựng cây khi con đứng trước cha | mock | N=unit.directTeam, P=unit.direct, C=unit.C |
| TC-US-04-07 | Gộp hai phân công cùng nhân viên | mock | A=assignment.worker, B=assignment.second |
| TC-US-04-08 | Tên nhóm chỉ có khoảng trắng | admin | P=unit.P |
| TC-US-04-09 | Mã cha sai định dạng | admin | abc |
| TC-US-04-10 | Mã cha đúng định dạng nhưng không tồn tại | admin | X=missing |
| TC-US-04-11 | Tạo nhóm dưới phòng ngừng hoạt động | admin | P=unit.off |
| TC-US-04-12 | Chặn hai cấp cùng loại | admin | P=unit.P |
| TC-US-04-13 | Đổi loại cha làm sai cấp của con | admin | P=unit.direct, N=unit.directTeam |
| TC-US-04-14 | Người chỉ xem tạo đơn vị | orgview | P=unit.P |
| TC-US-04-15 | Xem sơ đồ khi thiếu quyền nhân sự | orgview | C=unit.C |
| TC-US-04-16 | Ngừng và mở lại nhóm trống | admin | N=unit.empty, P=unit.Q |
| TC-US-04-17 | Ngừng phòng còn nhóm hoạt động | admin | P=unit.P, N=unit.N |
| TC-US-04-18 | Ngừng nhóm còn phân công | admin | N=unit.busy |
| TC-US-04-19 | Mở lại nhóm khi cha ngừng hoạt động | admin | P=unit.off, N=unit.offTeam |
| TC-US-04-20 | Chuyển đơn vị vào chính nó | admin | P=unit.direct, C=unit.C |
| TC-US-04-21 | Chuyển phòng xuống con trực tiếp | admin | P=unit.P, N=unit.N |
| TC-US-04-22 | Chuyển khối xuống cháu nhiều cấp | admin | C=unit.C, K=unit.K, P=unit.P, N=unit.N |
| TC-US-04-23 | Tự tham chiếu bằng UUID viết hoa | admin | P=unit.direct, C=unit.C |
| TC-US-04-24 | Ràng buộc DB chặn đơn vị tự làm cha | sql | P=unit.P |
| TC-US-05-01 | Gán chức danh và quản lý rồi tra cứu | admin | U=user.newuser, P=unit.P, J=position.staff, B=assignment.boss |
| TC-US-05-02 | Hiển thị đúng chức danh và quản lý sau tải lại | admin | U=user.newuser, P=unit.P, J=position.staff, B=assignment.boss |
| TC-US-05-03 | Tạo chức danh quản lý | admin | QA-Trưởng phòng |
| TC-US-05-04 | Đổi tên chức danh đang sử dụng | admin | A=assignment.worker, U=user.worker, J=position.staff, B=assignment.boss |
| TC-US-05-05 | Tên chức danh rỗng sau chuẩn hóa | admin | Theo Excel |
| TC-US-05-06 | Loại chức danh ngoài danh mục | admin | Theo Excel |
| TC-US-05-07 | Sửa chức danh không tồn tại | admin | X=missing, QA-SaiLoai |
| TC-US-05-08 | Không ngừng chức danh còn phân công | admin | J=position.staff |
| TC-US-05-09 | Không hạ chức danh đang được giao tạm quyền | admin | J=position.acting |
| TC-US-05-10 | Gán chức danh ngừng hoạt động | admin | U=user.newuser, P=unit.P, J=position.off |
| TC-US-05-11 | Thay quản lý mà không đổi chức danh | admin | A=assignment.worker, U=user.worker, J=position.staff, B=assignment.boss, C=assignment.other |
| TC-US-05-12 | Xóa liên kết quản lý bằng null | admin | A=assignment.worker, U=user.worker, B=assignment.boss |
| TC-US-05-13 | Thiếu trường quản lý khi cập nhật | admin | A=assignment.worker, B=assignment.boss |
| TC-US-05-14 | Phân công đích không tồn tại | admin | A=missing, B=assignment.boss |
| TC-US-05-15 | Quản lý không tồn tại | admin | A=assignment.worker, C=assignment.boss, B=missing |
| TC-US-05-16 | Quản lý có tài khoản bị khóa | admin | A=assignment.peer, B=assignment.locked |
| TC-US-05-17 | Quản lý bắt đầu đúng thời điểm cập nhật | admin | A=assignment.peer, B=assignment.starts, T |
| TC-US-05-18 | Quản lý kết thúc đúng thời điểm cập nhật | admin | A=assignment.peer, B=assignment.ends, T |
| TC-US-05-19 | Phân công đích đã hết hiệu lực | admin | A=assignment.ends, B=assignment.boss, T |
| TC-US-05-20 | Gán quản lý khi thiếu quyền cập nhật | userview | A=assignment.peer, B=assignment.boss |
| TC-US-05-21 | Không ghi khi thiếu nội dung sửa chức danh | mock | J=position.staff |
| TC-US-05-22 | Xử lý xung đột khi cập nhật quản lý | mock | A=assignment.peer, B=assignment.boss |
| TC-US-05-23 | Tự gán phân công làm quản lý | admin | A=assignment.worker, B=assignment.boss |
| TC-US-05-24 | Tự quản lý qua phân công kiêm nhiệm | admin | A=assignment.worker, B=assignment.second |
| TC-US-05-25 | Chặn vòng quản lý hai người | admin | A=assignment.boss, B=assignment.chief |
| TC-US-05-26 | Chặn vòng quản lý qua nhiều cấp | admin | A=assignment.worker, B=assignment.boss, C=assignment.chief |
| TC-US-05-27 | Hai cập nhật quản lý đối ứng đồng thời | admin | A=assignment.peer, B=assignment.other |
| TC-US-05-28 | Ràng buộc DB chặn quản lý trùng phân công | sql | A=assignment.worker |
