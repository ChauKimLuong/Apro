# DANH MỤC TEST CASE TRUY VẾT SRS – CHƯƠNG 6

**Đề tài:** Nền tảng cấu hình, vận hành và giám sát quy trình phê duyệt nội bộ cho doanh nghiệp (ORVA)

**SVTH:** Châu Kim Lương – 23110259; Đặng Công Quân – 23110291. **GVHD:** TS. Mai Anh Thơ.

**Baseline:** 12/12/2026; repository Apro, HEAD `6bb86bf` và working tree tại ngày rà soát. Yêu cầu là mục tiêu nghiệm thu, không phải kết quả kiểm thử. Mẫu 4B cần được GVHD xác nhận.

Mỗi mã dưới đây là một nhóm test case; tách ca dương, âm, biên thành hậu tố A/B/C khi chạy; giữ ID gốc để truy vết. Điều kiện chung: DB thử nghiệm riêng; seed tài khoản/phân công theo role; dữ liệu độc lập cho từng ca; ghi thời điểm, version, request/round/task ID, phản hồi và ảnh/log. Kết quả chưa chạy, không đánh dấu PASS.

| Mã test | Yêu cầu | Dữ liệu / thao tác / kỳ vọng | Kết quả |
| --- | --- | --- | --- |
| TC-US-01 | US-01 (F-01) | Có tài khoản ACTIVE; nhập đúng mật khẩu → phiên hợp lệ, /auth/me trả đúng tài khoản; sai mật khẩu hoặc tài khoản khóa → từ chối; sau đăng xuất hoặc hết hạn, phiên không dùng lại được. | Chưa chạy |
| TC-US-02 | US-02 (F-01) | Có USER_CREATE/UPDATE; tạo email mới hợp lệ → một User; email trùng → không tạo; khóa → tài khoản không thể tiếp tục dùng phiên để truy cập. | Chưa chạy |
| TC-US-03 | US-03 (F-01) | Mã khôi phục hợp lệ chưa hết hạn → mật khẩu mới đăng nhập được; mã sai, đã dùng hoặc hết hạn → không đổi; mật khẩu cũ không còn hợp lệ. | Chưa chạy |
| TC-US-04 | US-04 (F-02) | Có quyền quản lý; thêm phòng ban thuộc công ty, nhóm thuộc phòng → cây phản ánh đúng; tạo quan hệ vòng hoặc cha không hợp lệ → từ chối. | Chưa chạy |
| TC-US-05 | US-05 (F-02) | Tạo chức danh hợp lệ → lưu; vô hiệu hóa chức danh có phân công đang hoạt động phải tuân ràng buộc, không để phân công mất hiệu lực ngoài quy tắc. | Chưa chạy |
| TC-US-06 | US-06 (F-03) | Nhân viên có phân công chính; tạo kiêm nhiệm hợp lệ → cả hai được lưu; điều chuyển → kết thúc phân công cũ, tạo phân công mới, giữ lịch sử; người quản lý không được tạo chu trình. | Chưa chạy |
| TC-US-07 | US-07 (F-03) | Cấp quyền trong đơn vị có hiệu lực → thao tác đúng phạm vi thành công; ngoài phạm vi, trước ngày hiệu lực, sau hết hạn hoặc thu hồi → từ chối. | Chưa chạy |
| TC-US-08 | US-08 (F-03) | Có hai phân công khác phạm vi; đổi ngữ cảnh → quyền và dữ liệu thay đổi tương ứng; giả mạo assignment của người khác → từ chối. | Chưa chạy |
| TC-US-09 | US-09 (F-04) | Thiết kế với TEXT, TEXTAREA, NUMBER, DATE, CHECKBOX, SELECT; lưu hợp lệ → hiển thị theo thứ tự; key trùng, chọn ngoài options hoặc dữ liệu sai kiểu → từ chối. | Chưa chạy |
| TC-US-10 | US-10 (F-05) | Nháp có đủ dữ liệu và quyền → PENDING_REVIEW; người không có quyền hoặc trạng thái sai → không chuyển. | Chưa chạy |
| TC-US-11 | US-11 (F-05) | Mẫu chờ thẩm định; người được phân công và có quyền chấp thuận hoặc trả → đúng trạng thái, lưu người xử lý và nhận xét; người khác không được duyệt. | Chưa chạy |
| TC-US-12 | US-12 (F-05) | Mẫu đủ điều kiện được ban hành → nhân viên thuộc phạm vi thấy mẫu; vô hiệu hóa → không tạo mới theo mẫu; lịch sử hồ sơ vẫn tra cứu được. | Chưa chạy |
| TC-US-13 | US-13 (F-05) | Mẫu đang ACTIVE v1; tạo working draft v2 và ban hành → mẫu mới dùng v2, hồ sơ đã gửi v1 vẫn xem revision v1; hủy draft không sửa v1. | Chưa chạy |
| TC-US-14 | US-14 (F-06) | Workflow DRAFT có ≥2 bước; đổi thứ tự → stepIndex phản ánh thứ tự mới; sửa workflow đã ACTIVE trực tiếp → từ chối. | Chưa chạy |
| TC-US-15 | US-15 (F-06) | Bước ALL/ANY điều kiện với trường NUMBER; dưới, bằng, trên ngưỡng và tổ hợp đúng → chạy/bỏ qua theo bảng chân trị; điều kiện sai kiểu hoặc SLA không hợp lệ → từ chối. | Chưa chạy |
| TC-US-16 | US-16 (F-07) | Cấu hình DIRECT_MANAGER, MANAGER_LEVEL, ASSIGNMENT, POSITION, ROLE; trên dữ liệu mẫu → tập người đủ quyền đúng, cùng một user chỉ có một task trong bước, không có chính người gửi. | Chưa chạy |
| TC-US-17 | US-17 (F-07) | Hai người A/B; ALL: hai đồng ý mới qua, một từ chối thì dừng; ANY: một đồng ý thì qua, hai từ chối mới dừng. Task dư đóng khi bước kết thúc. | Chưa chạy |
| TC-US-18 | US-18 (F-08) | Dữ liệu và quyết định giả lập tại các biên; mô phỏng hiển thị đúng bước chạy/bỏ qua, tập người và kết quả theo cùng quy tắc thực thi; không tạo Request/Task thật. Cấu hình sai không ban hành. | Chưa chạy |
| TC-US-19 | US-19 (F-08) | Workflow v1 đang dùng; kích hoạt v2 → hồ sơ mới dùng phiên bản hiệu lực, hồ sơ cũ giữ workflowId v1; bản v1 không sửa trực tiếp. | Chưa chạy |
| TC-US-20 | US-20 (F-09) | Mẫu ACTIVE phù hợp; tạo draft → DRAFT, dữ liệu giữ sau tải lại; truy cập draft của người khác → bị từ chối; sửa draft với version cũ → xung đột. | Chưa chạy |
| TC-US-21 | US-21 (F-09) | Hồ sơ có trường bắt buộc, kiểu đúng và workflow hiệu lực; gửi → round=1, lưu submission, chọn workflowId, sinh step run/task hoặc BLOCKED; thiếu dữ liệu → không gửi. | Chưa chạy |
| TC-US-22 | US-22 (F-09) | Đính kèm A ở vòng 1; bổ sung B và lưu vòng 2 → vòng 1 vẫn tải đúng A, vòng 2 liên kết tập tài liệu của vòng mới; tải file ngoài quyền → từ chối. | Chưa chạy |
| TC-US-23 | US-23 (F-09) | Hồ sơ DRAFT hoặc PENDING, đúng chủ sở hữu → CANCELLED, nhiệm vụ còn mở đóng; hồ sơ NEEDS_REVISION, đã kết thúc hoặc người khác → từ chối. | Chưa chạy |
| TC-US-24 | US-24 (F-10) | Nhiệm vụ PENDING đúng phân công, hồ sơ PENDING đúng vòng; approve → trạng thái task APPROVED, audit, tổng hợp; task cũ/khác người → từ chối. | Chưa chạy |
| TC-US-25 | US-25 (F-10) | Có quyền từ chối với task PENDING; gửi lý do hợp lệ → REJECTED, tổng hợp theo ALL/ANY; thiếu quyền hoặc lý do không hợp lệ → từ chối. | Chưa chạy |
| TC-US-26 | US-26 (F-10) | Task hợp lệ, lý do bổ sung; thực hiện → NEEDS_REVISION, bước REVISION_REQUESTED, đóng nhiệm vụ chờ của vòng, giữ quyết định cũ. | Chưa chạy |
| TC-US-27 | US-27 (F-09/F-10) | NEEDS_REVISION vòng 1, đổi giá trị qua ngưỡng; gửi lại → round=2, cùng workflowId/templateVersion, đánh giá lại từ đầu theo submission vòng 2; dữ liệu vòng 1 bất biến. | Chưa chạy |
| TC-US-28 | US-28 (F-10) | Gửi đồng thời hai quyết định cho cùng task; tối đa một update và một audit; retry cùng nội dung có thể trả kết quả cũ, quyết định khác bị xung đột; không tạo bước trùng. | Chưa chạy |
| TC-US-29 | US-29 (F-10) | ALL có quy tắc không giải được hoặc không có ứng viên; ANY không có ứng viên → BLOCKED, có lý do, không tự thông qua; ANY có ít nhất một ứng viên hợp lệ → tạo task. | Chưa chạy |
| TC-US-30 | US-30 (F-11) | Ủy quyền hợp lệ từ A tới B, thời điểm trong hiệu lực và đúng phạm vi → B được xử lý theo chính sách; ngoài hiệu lực, tự duyệt, sai phạm vi hoặc sau thu hồi → không được; audit ghi người thao tác thực tế. | Chưa chạy |
| TC-US-31 | US-31 (F-11) | Task PENDING, người nhận đủ quyền và không phải người gửi → chuyển quyền xử lý, ghi lý do/người chuyển; A không còn quyền, B có quyền; task kết thúc không chuyển được. | Chưa chạy |
| TC-US-32 | US-32 (F-12) | Task PENDING có dueAt/remindAt; tại remindAt trước dueAt → một thông báo đúng người trong ≤120s; chạy scheduler lại không trùng; task đã đóng không nhắc. | Chưa chạy |
| TC-US-33 | US-33 (F-12) | Task còn PENDING tại dueAt có escalationAssignment đủ quyền → thông báo quá hạn ≤120s đúng người; không tự chuyển assignee hay tự phê duyệt; không trùng. | Chưa chạy |
| TC-US-34 | US-34 (F-12) | Thông báo của phân công hiện tại → hiển thị, đánh dấu readAt; thông báo của phân công khác → không được sửa/xem. | Chưa chạy |
| TC-US-35 | US-35 (F-13) | Hồ sơ có nhiều bước, vòng và task → hiển thị đúng bước/người chịu trách nhiệm hoặc BLOCKED; lọc hộp việc đúng phân công; người không liên quan không truy cập. | Chưa chạy |
| TC-US-36 | US-36 (F-13) | Quyết định có audit chứa task, request, actor, time, event; truy ngược step run/round và comment; không có API sửa/xóa quyết định; người trái quyền không truy cập. | Chưa chạy |
| TC-US-37 | US-37 (F-13) | Trao đổi hoặc nhận xét gắn hồ sơ đúng đối tượng và thời điểm, người có quyền xem được; người ngoài phạm vi không xem/ghi; tối thiểu lưu lý do quyết định; trao đổi độc lập cần xác nhận. | Chưa chạy |
| TC-US-38 | US-38 (F-14) | Bộ seed có kết quả biết trước; số hồ sơ từng trạng thái, số quá hạn, thời gian xử lý và bước tồn đọng đúng 100%; đổi lọc/phạm vi → tổng đúng, không rò dữ liệu. | Chưa chạy |
| TC-US-39 | US-39 (F-14) | Hồ sơ có revision, trường và quyết định → bản in/PDF đúng vòng và dữ liệu; CSV đúng bộ lọc/quyền, mã hóa tiếng Việt, không xuất bản ghi ngoài phạm vi. | Chưa chạy |
| TC-US-40 | US-40 (F-06/F-08/F-09/F-10) | Cấu hình mua sắm, nghỉ phép, công tác không sửa engine; mỗi mẫu gửi và xử lý tới trạng thái kết thúc đúng kịch bản, lưu dữ liệu và nhật ký. | Chưa chạy |

| Mã test | Yêu cầu | Phương pháp | Kết quả |
| --- | --- | --- | --- |
| TC-NFR-01 | NFR-01: Hiệu năng truy vấn | P95 API danh sách tối đa 50 hồ sơ ≤ 2 giây; ≥1.000 hồ sơ mẫu, 10 VU đồng thời. Load test; ghi route, dữ liệu, P95, số mẫu, cấu hình. | Chưa đo |
| TC-NFR-02 | NFR-02: Hiệu năng xử lý | P95 API gửi hoặc phê duyệt ≤ 2 giây, 10 VU, quy trình đại diện; không tính truyền tệp/email. Load test submit/approve; mỗi VU dùng hồ sơ/task riêng. | Chưa đo |
| TC-NFR-03 | NFR-03: Ổn định | 10 VU liên tục 10 phút; lỗi ngoài dự kiến ≤ 1%. Tổng lỗi ngoài dự kiến / số request ×100%; lưu log. | Chưa đo |
| TC-NFR-04 | NFR-04: Bảo mật | 100% kịch bản trái quyền bị từ chối; 0 secret/khóa API lộ trong scan nghiệm thu. Authorization test, secret scan; gồm tự duyệt/IDOR/hết hạn. | Chưa đo |
| TC-NFR-05 | NFR-05: Toàn vẹn | 0 quyết định hợp lệ thứ hai/task; 0 giao dịch mất nhất quán trong danh mục kiểm thử. Concurrency và rollback test; đối chiếu DB trước/sau. | Chưa đo |
| TC-NFR-06 | NFR-06: Kịp thời | 100% sự kiện nhắc hạn/chuyển cấp đủ điều kiện ghi nhận ≤120 giây. Đo createdAt − thời điểm đủ điều kiện; chạy scheduler thật. | Chưa đo |

## Các ca trọng yếu phải tách khi triển khai kiểm thử

| Mã | Điều kiện và hành động | Kết quả kiểm chứng DB/API |
| --- | --- | --- |
| TC-US-15-A/B/C | 9.999.999, 10.000.000, 10.000.001 VND với GTE 10 triệu | lần lượt SKIPPED, RUNNING, RUNNING |
| TC-US-15-D/E/F/G | AND/OR của 2 điều kiện, chạy đủ 4 tổ hợp T/T,T/F,F/T,F/F | ALL chỉ T/T đúng, ANY chỉ F/F sai |
| TC-US-17-A/B | ALL: A duyệt rồi B duyệt; A từ chối | lần đầu chờ, lần hai qua; ca từ chối kết thúc ngay |
| TC-US-17-C/D | ANY: A duyệt; A từ chối rồi B từ chối | qua ngay và B CANCELLED; hai từ chối mới kết thúc |
| TC-US-19-A | gửi hồ sơ v1, activate v2, gửi hồ sơ mới | id workflow v1 của hồ sơ cũ không đổi, hồ sơ mới v2 |
| TC-US-27-A | vòng 1 dưới ngưỡng, trả bổ sung, vòng 2 trên ngưỡng | cùng workflow, round 2, bước điều kiện chạy, snapshot vòng 1 không đổi |
| TC-US-28-A | hai POST approve/reject đồng thời, cùng task | 1 quyết định hợp lệ, 1 audit, không tạo step run trùng |
| TC-US-28-B | retry approve cùng nội dung trên task vừa xử lý | trả lại kết quả cũ hoặc thông báo xung đột đúng quy tắc, không thêm audit |
| TC-US-28-C | inject failure trước khi commit giao dịch | DB trước/sau không có task/audit/step/request cập nhật dở |
| TC-US-29-A/B/C | ALL thiếu một rule; ANY còn một rule; ANY không ứng viên | BLOCKED; RUNNING; BLOCKED |
| TC-US-32-A/B/C | thời gian trước nhắc, đúng remindAt, chạy lại | 0; 1 thông báo; vẫn 1 |
| TC-US-33-A/B | đúng dueAt, assignee/escalation hợp lệ; escalation không quyền | 1 đúng người trong ≤120s, không đổi assignee; 0 thông báo trái quyền |
| TC-US-30-A/B | ủy quyền còn/hết hạn hoặc thu hồi | chỉ đúng phạm vi và thời hạn được xử lý; đánh dấu gap nếu chưa có API |

Chạy thêm các test hiện hữu tại backend/test, backend/src/**/*.http, frontend/tests. Không quy đổi test chưa chạy thành kết quả đạt; lập ma trận Actual/Expected, Pass/Fail/Blocked, evidence và defect ID.
