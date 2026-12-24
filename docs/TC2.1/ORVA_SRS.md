# ĐẶC TẢ YÊU CẦU PHẦN MỀM (SRS)

**Đề tài:** Nền tảng cấu hình, vận hành và giám sát quy trình phê duyệt nội bộ cho doanh nghiệp (ORVA)

**SVTH:** Châu Kim Lương – 23110259; Đặng Công Quân – 23110291. **GVHD:** TS. Mai Anh Thơ.

**Baseline:** 12/12/2026; repository Apro, HEAD `6bb86bf` và working tree tại ngày rà soát. Yêu cầu là mục tiêu nghiệm thu, không phải kết quả kiểm thử. Mẫu 4B cần được GVHD xác nhận.

## 1. Mục đích và phạm vi

ORVA là MVP web cho một doanh nghiệp, cho phép thiết kế biểu mẫu, cấu hình quy trình và thực thi phê duyệt qua dữ liệu thay vì viết lại engine cho từng loại đề nghị. Phạm vi: 14 nhóm chức năng F-01–F-14 trong dự thảo Mẫu 4B; ba quy trình minh họa mua sắm, nghỉ phép, công tác. Không gồm multi-tenant, quy trình con, BPMN engine tổng quát, lịch nghỉ trong SLA, thông báo nghiệp vụ email/SMS, OCR, AI gợi ý, ERP/kế toán/chữ ký số. Email khôi phục tài khoản không phải thông báo nghiệp vụ.

## 2. Tác nhân và phân quyền

| Tác nhân | Mục tiêu | Ràng buộc |
| --- | --- | --- |
| Nhân viên | Tạo/gửi/bổ sung/hủy, theo dõi và nhận thông báo | Chỉ hồ sơ thuộc ngữ cảnh hoặc quyền được cấp. |
| Người phê duyệt | Hộp việc, duyệt/từ chối/trả bổ sung, ủy quyền khi được phép | Không tự duyệt, phải đúng task và phân công. |
| Quản trị viên | Tổ chức, nhân sự, cấp quyền; thiết kế và ban hành theo quyền | Không suy ra quyền phê duyệt hồ sơ chỉ từ vai trò quản trị. |
| Lãnh đạo | Giám sát và báo cáo; phê duyệt nếu được giao | Chỉ phạm vi được cấp. |
| Hệ thống | Kiểm tra, lưu trữ, điều phối, lịch chạy nền | Không tự quyết định thay người khi bước cần phê duyệt. |

Tác nhân chức năng thiết kế/thẩm định là vai trò nghiệp vụ có thể được cấp cho các tác nhân trên. Một User có nhiều EmployeeAssignment; vai trò được gán cho phân công, không đồng nhất tài khoản với chức danh. Phạm vi quyền là GLOBAL hoặc ORGANIZATIONAL_UNIT.

## 3. Mô hình nghiệp vụ

As-is là mô hình khái quát từ vấn đề trong W11 và khảo sát 21 người (không khẳng định là quy trình của một doanh nghiệp cụ thể). Hồ sơ thường lập và chuyển qua nhiều kênh, người gửi chủ động nhắc và người duyệt tự chuyển tiếp. Thiếu một nguồn dữ liệu tập trung về trạng thái và lịch sử.

```mermaid
flowchart TD
 A([Bắt đầu]) --> B["Nhân viên: lập đề nghị Word/Excel/giấy"] --> C["Nhân viên: gửi qua email/tin nhắn"] --> D["Người duyệt: đọc, kiểm tra và xác định cấp duyệt"] --> E{Đủ thông tin?}
 E -- Không --> F["Trả lại, trao đổi bổ sung"] --> B
 E -- Có --> G{Đồng ý?}
 G -- Không --> H["Thông báo từ chối thủ công"] --> K([Kết thúc])
 G -- Có --> I{Còn cấp duyệt?}
 I -- Có --> J["Chuyển tiếp, nhắc thủ công"] --> D
 I -- Không --> L["Thông báo kết quả và lưu hồ sơ phân tán"] --> K
```

![Hình 3.1 – As-is](diagrams/BP-01.png)

*Hình 3.1. Quy trình xử lý đề nghị nội bộ hiện tại (as-is; sơ đồ hoạt động).*

To-be: người dùng nhập thông tin và ra quyết định; hệ thống (HT) tự kiểm tra quyền/dữ liệu, chốt phiên bản, xét điều kiện, xác định người, tạo nhiệm vụ, tổng hợp, cập nhật trạng thái, ghi nhật ký và thông báo. Nhắc hạn/chuyển cấp chạy nền; không thay thế quyết định của con người.

```mermaid
flowchart TD
 A([Bắt đầu]) --> B["Nhân viên: chọn mẫu ACTIVE, nhập dữ liệu"] --> C["Nhân viên: gửi hồ sơ"] --> D["HT: xác thực, kiểm tra dữ liệu và chốt phiên bản"] --> E{Hợp lệ?}
 E -- Không --> B
 E -- Có --> F["HT: tạo submission, mở bước 1 vô điều kiện rồi tìm bước kế tiếp"] --> G{Còn bước?}
 G -- Không --> Z["HT: APPROVED, thông báo"] --> T([Kết thúc])
 G -- Có --> H{Điều kiện khớp?}
 H -- Không --> I["HT: SKIPPED"] --> G
 H -- Có --> J["HT: resolve người duyệt và SLA"] --> K{Đủ ứng viên?}
 K -- Không --> L["HT: BLOCKED, lưu lý do"] --> M([Chờ xử lý vận hành])
 K -- Có --> N["HT: tạo task, nhắc hạn/chuyển cấp"] --> O["Người duyệt: quyết định"] --> P{Quyết định}
 P -- Bổ sung --> Q["HT: NEEDS_REVISION, đóng task chờ"] --> R["Nhân viên: bổ sung, gửi lại"] --> S["HT: tăng round, giữ phiên bản"] --> F
 P -- Đồng ý hoặc từ chối --> U["HT: tổng hợp ALL/ANY"] --> V{Bước kết thúc?}
 V -- Chưa --> O
 V -- Qua --> G
 V -- Từ chối --> W["HT: REJECTED, đóng task, thông báo"] --> T
```

![Hình 3.2 – To-be](diagrams/BP-02.png)

*Hình 3.2. Quy trình phê duyệt nội bộ đề xuất (to-be; sơ đồ hoạt động).*

Nhánh cấu hình trước khi vận hành: người thiết kế tạo biểu mẫu, gửi thẩm định; người có quyền thẩm định và ban hành revision; người cấu hình tạo workflow DRAFT cho revision, cấu hình bước/điều kiện/người duyệt/SLA, kiểm tra và mô phỏng; người có quyền kích hoạt. Chỉ biểu mẫu và quy trình hợp lệ mới được dùng để gửi hồ sơ. Người vận hành theo dõi hộp việc, thời hạn và báo cáo; xử lý BLOCKED theo chính sách được xác nhận, không tự thông qua.

## 4. Quy tắc nghiệp vụ

| Mã | Quy tắc |
| --- | --- |
| BR-01 | Tài khoản email duy nhất; chỉ tài khoản hợp lệ ACTIVE được xác thực; trạng thái khóa/vô hiệu phải chặn truy cập. |
| BR-02 | Mật khẩu/mã khôi phục/token phiên được lưu dưới dạng hash; phiên/mã hết hạn hoặc bị thu hồi không còn hiệu lực. |
| BR-03 | Cơ cấu một công ty; đơn vị cha hợp lệ, không có vòng; không phá tham chiếu khi đổi trạng thái đơn vị/chức danh. |
| BR-04 | Phân công gắn user, chức danh, đơn vị, quản lý; một phân công chính đang hiệu lực theo chính sách; điều chuyển bảo toàn lịch sử; ngữ cảnh phải thuộc user và còn hiệu lực. |
| BR-05 | Kiểm tra xác thực, quyền theo role, phân công, scope, hiệu lực và điều kiện đối tượng ở backend; chỉ cấp dữ liệu trong phạm vi. |
| BR-06 | Trường biểu mẫu có key và sortOrder duy nhất mỗi revision; dữ liệu khi gửi có đúng kiểu, trường bắt buộc, options hợp lệ. |
| BR-07 | Chuyển trạng thái biểu mẫu theo quyền: DRAFT/RETURNED → PENDING_REVIEW; thẩm định trả hoặc chấp thuận/ban hành; ACTIVE ↔ INACTIVE theo quyền; không tự suy ra quyền từ giao diện. |
| BR-08 | Revision biểu mẫu đã sử dụng phải được giữ; working draft không ghi đè revision hiện hành; hồ sơ lưu tham chiếu revision bất biến để tái dựng bản chụp. |
| BR-09 | Workflow có version riêng theo revision biểu mẫu; các bước tuần tự theo stepIndex duy nhất, bước số 1 bắt buộc vô điều kiện; sửa cấu hình qua DRAFT, chỉ kích hoạt cấu hình hợp lệ. |
| BR-10 | Điều kiện từng bước dùng ALL (AND) hoặc ANY (OR); bước đầu bắt buộc vô điều kiện (conditions=null); điều kiện rỗng là bước vô điều kiện; sai điều kiện thì SKIPPED, không tạo task. Toán tử phải tương thích kiểu trường. |
| BR-11 | SLA liên tục: dueAt = thời điểm tạo task + slaMinutes; remindAt = dueAt − remindBeforeMinutes; không tính lịch làm việc/ngày nghỉ; không SLA thì không có mốc. |
| BR-12 | Resolve ứng viên từ DIRECT_MANAGER, MANAGER_LEVEL, ASSIGNMENT, POSITION, ROLE; kiểm tra quyền/phạm vi, loại người tạo hồ sơ và gộp trùng theo user. Vị trí chọn cấp đơn vị gần nhất có ứng viên hợp lệ. |
| BR-13 | ALL: qua khi tất cả đồng ý, từ chối ngay khi một người từ chối. ANY: qua ngay khi một người đồng ý, từ chối khi tất cả từ chối. Task còn PENDING đóng khi bước kết thúc. |
| BR-14 | Lần gửi đầu cố định workflowId và cặp formTemplateId/templateVersion; bản ban hành mới không tác động hồ sơ đang chạy hoặc vòng gửi lại. |
| BR-15 | Chủ hồ sơ và đúng phân công được tạo, cập nhật, gửi, hủy khi DRAFT hoặc PENDING; dữ liệu gửi được kiểm tra lại; draftVersion giúp kiểm soát cập nhật đồng thời. |
| BR-16 | Một step run cho mỗi request/round/step. ALL có rule chưa resolve hoặc không ứng viên → BLOCKED; ANY chỉ BLOCKED khi không ứng viên. Không tự bỏ qua bước cần duyệt. |
| BR-17 | Mỗi lần gửi lưu RequestSubmission theo khóa (requestId, round), dữ liệu JSON và tập SubmissionAttachment; không làm mất nội dung vòng trước khi sửa tệp. |
| BR-18 | Trạng thái kết thúc APPROVED/REJECTED/CANCELLED không tiếp tục quyết định. Khi hủy hoặc trả bổ sung, đóng task đang chờ theo quy tắc; bước còn mở không được xử lý sau đó. |
| BR-19 | Chỉ task PENDING, step RUNNING, request PENDING, vòng hiện hành và người được giao đủ quyền mới quyết định; tối đa một quyết định và một audit liên kết task; retry đồng nhất không tạo sự kiện mới. |
| BR-20 | Yêu cầu bổ sung đưa hồ sơ sang NEEDS_REVISION, đóng nhiệm vụ chờ vòng cũ; gửi lại tăng round, giữ workflow/revision và xét lại toàn bộ bước theo dữ liệu vòng mới. |
| BR-21 | Khóa hồ sơ, kiểm tra lại điều kiện sau khóa, ghi task/audit/step/request trong cùng giao dịch; khi lỗi rollback toàn bộ; ràng buộc unique là lớp bảo vệ bổ sung. |
| BR-22 | Ủy quyền/chuyển giao phải có phạm vi, thời hạn (ủy quyền), người nhận đủ điều kiện, không tự duyệt, có thể thu hồi, lưu lịch sử và người thực hiện thực tế. Đây là yêu cầu thiết kế cần hoàn thiện, không mô tả như đã triển khai. |
| BR-23 | Nhắc hạn khi remindAt ≤ now < dueAt; thông báo chuyển cấp khi now ≥ dueAt và người nhận hợp lệ; chỉ task PENDING của luồng đang chạy; chống lặp theo task/type/recipient. Chuyển cấp thông báo không đổi assignee. |
| BR-24 | Tra cứu lịch sử theo quyền; dấu vết quyết định không sửa/xóa qua nghiệp vụ; thời gian, actor, task, request, round và nội dung truy xuất được qua quan hệ. |
| BR-25 | Báo cáo, tìm kiếm, xuất CSV/PDF chỉ dùng dữ liệu trong phạm vi; đối chiếu bộ lọc và kết quả kỳ vọng; không chứa dữ liệu nhạy cảm ngoài quyền. |

## 5. Yêu cầu chức năng và tiêu chí chấp nhận

Mỗi dòng là một User Story, có tiền điều kiện, thao tác, kết quả kiểm chứng được và mã test tương ứng. Các trường hợp tích cực và âm phải được tách thành test case con trong danh mục kiểm thử. Cột đối chiếu chỉ dẫn tới mô-đun, không phải xác nhận đã chạy thành công.

| Mã | Nhóm cam kết | User story | Acceptance criteria (Given → When → Then) | BR | Test case | Điểm đối chiếu |
| --- | --- | --- | --- | --- | --- | --- |
| US-01 | F-01 | Là Nhân viên, tôi muốn đăng nhập, đăng xuất và quản lý phiên để truy cập an toàn. | Có tài khoản ACTIVE; nhập đúng mật khẩu → phiên hợp lệ, /auth/me trả đúng tài khoản; sai mật khẩu hoặc tài khoản khóa → từ chối; sau đăng xuất hoặc hết hạn, phiên không dùng lại được. | BR-01, BR-02 | TC-US-01 | auth |
| US-02 | F-01 | Là Quản trị viên, tôi muốn tạo, kích hoạt và khóa tài khoản nhân viên để kiểm soát người truy cập. | Có USER_CREATE/UPDATE; tạo email mới hợp lệ → một User; email trùng → không tạo; khóa → tài khoản không thể tiếp tục dùng phiên để truy cập. | BR-01, BR-02 | TC-US-02 | users |
| US-03 | F-01 | Là Nhân viên, tôi muốn đổi hoặc khôi phục mật khẩu để khôi phục quyền truy cập. | Mã khôi phục hợp lệ chưa hết hạn → mật khẩu mới đăng nhập được; mã sai, đã dùng hoặc hết hạn → không đổi; mật khẩu cũ không còn hợp lệ. | BR-02 | TC-US-03 | auth |
| US-04 | F-02 | Là Quản trị viên, tôi muốn quản lý cây đơn vị để phản ánh cơ cấu tổ chức. | Có quyền quản lý; thêm phòng ban thuộc công ty, nhóm thuộc phòng → cây phản ánh đúng; tạo quan hệ vòng hoặc cha không hợp lệ → từ chối. | BR-03 | TC-US-04 | organization |
| US-05 | F-02 | Là Quản trị viên, tôi muốn quản lý chức danh và trạng thái để xác định vị trí nhân sự. | Tạo chức danh hợp lệ → lưu; vô hiệu hóa chức danh có phân công đang hoạt động phải tuân ràng buộc, không để phân công mất hiệu lực ngoài quy tắc. | BR-03, BR-04 | TC-US-05 | organization |
| US-06 | F-03 | Là Quản trị viên, tôi muốn tạo phân công chính, kiêm nhiệm và điều chuyển để quản lý quan hệ quản lý. | Nhân viên có phân công chính; tạo kiêm nhiệm hợp lệ → cả hai được lưu; điều chuyển → kết thúc phân công cũ, tạo phân công mới, giữ lịch sử; người quản lý không được tạo chu trình. | BR-04 | TC-US-06 | users |
| US-07 | F-03 | Là Quản trị viên, tôi muốn gán, thu hồi vai trò và phạm vi để cấp quyền tối thiểu. | Cấp quyền trong đơn vị có hiệu lực → thao tác đúng phạm vi thành công; ngoài phạm vi, trước ngày hiệu lực, sau hết hạn hoặc thu hồi → từ chối. | BR-05 | TC-US-07 | authorization |
| US-08 | F-03 | Là Nhân viên, tôi muốn chọn phân công đang hiệu lực để thao tác đúng trách nhiệm. | Có hai phân công khác phạm vi; đổi ngữ cảnh → quyền và dữ liệu thay đổi tương ứng; giả mạo assignment của người khác → từ chối. | BR-04, BR-05 | TC-US-08 | employee-assignments |
| US-09 | F-04 | Là Người thiết kế biểu mẫu, tôi muốn tạo biểu mẫu động và cấu hình trường để chuẩn hóa nhập liệu. | Thiết kế với TEXT, TEXTAREA, NUMBER, DATE, CHECKBOX, SELECT; lưu hợp lệ → hiển thị theo thứ tự; key trùng, chọn ngoài options hoặc dữ liệu sai kiểu → từ chối. | BR-06 | TC-US-09 | form-templates |
| US-10 | F-05 | Là Người thiết kế biểu mẫu, tôi muốn gửi bản nháp thẩm định để kiểm soát chất lượng. | Nháp có đủ dữ liệu và quyền → PENDING_REVIEW; người không có quyền hoặc trạng thái sai → không chuyển. | BR-07 | TC-US-10 | form-templates |
| US-11 | F-05 | Là Người thẩm định, tôi muốn chấp thuận hoặc trả chỉnh sửa biểu mẫu để kiểm soát nội dung ban hành. | Mẫu chờ thẩm định; người được phân công và có quyền chấp thuận hoặc trả → đúng trạng thái, lưu người xử lý và nhận xét; người khác không được duyệt. | BR-07 | TC-US-11 | form-templates |
| US-12 | F-05 | Là Người quản trị biểu mẫu, tôi muốn ban hành, vô hiệu và tái kích hoạt mẫu để quản lý danh mục sử dụng. | Mẫu đủ điều kiện được ban hành → nhân viên thuộc phạm vi thấy mẫu; vô hiệu hóa → không tạo mới theo mẫu; lịch sử hồ sơ vẫn tra cứu được. | BR-07, BR-08 | TC-US-12 | form-templates |
| US-13 | F-05 | Là Người thiết kế biểu mẫu, tôi muốn tạo và ban hành revision mới để thay đổi mà không mất lịch sử. | Mẫu đang ACTIVE v1; tạo working draft v2 và ban hành → mẫu mới dùng v2, hồ sơ đã gửi v1 vẫn xem revision v1; hủy draft không sửa v1. | BR-08 | TC-US-13 | form-templates |
| US-14 | F-06 | Là Người cấu hình quy trình, tôi muốn thêm, sửa, xóa và sắp thứ tự bước trực quan để định nghĩa luồng nhiều cấp. | Workflow DRAFT có ≥2 bước; đổi thứ tự → stepIndex phản ánh thứ tự mới; sửa workflow đã ACTIVE trực tiếp → từ chối. | BR-09 | TC-US-14 | workflows |
| US-15 | F-06 | Là Người cấu hình quy trình, tôi muốn đặt điều kiện AND/OR và SLA để chỉ kích hoạt bước phù hợp. | Bước ALL/ANY điều kiện với trường NUMBER; dưới, bằng, trên ngưỡng và tổ hợp đúng → chạy/bỏ qua theo bảng chân trị; điều kiện sai kiểu hoặc SLA không hợp lệ → từ chối. | BR-10, BR-11 | TC-US-15 | workflows |
| US-16 | F-07 | Là Người cấu hình quy trình, tôi muốn chọn người duyệt theo tổ chức hoặc cấu hình để giao đúng trách nhiệm. | Cấu hình DIRECT_MANAGER, MANAGER_LEVEL, ASSIGNMENT, POSITION, ROLE; trên dữ liệu mẫu → tập người đủ quyền đúng, cùng một user chỉ có một task trong bước, không có chính người gửi. | BR-12 | TC-US-16 | workflow-execution |
| US-17 | F-07 | Là Người cấu hình quy trình, tôi muốn chọn ALL hoặc ANY để đúng chính sách tổng hợp. | Hai người A/B; ALL: hai đồng ý mới qua, một từ chối thì dừng; ANY: một đồng ý thì qua, hai từ chối mới dừng. Task dư đóng khi bước kết thúc. | BR-13 | TC-US-17 | workflow-execution |
| US-18 | F-08 | Là Người cấu hình quy trình, tôi muốn kiểm tra và mô phỏng quy trình trước ban hành để phát hiện cấu hình sai. | Dữ liệu và quyết định giả lập tại các biên; mô phỏng hiển thị đúng bước chạy/bỏ qua, tập người và kết quả theo cùng quy tắc thực thi; không tạo Request/Task thật. Cấu hình sai không ban hành. | BR-09, BR-10, BR-12, BR-13 | TC-US-18 | workflows; kiểm chứng mô phỏng |
| US-19 | F-08 | Là Người cấu hình quy trình, tôi muốn tạo bản nháp và kích hoạt phiên bản mới để không làm đổi hồ sơ đang chạy. | Workflow v1 đang dùng; kích hoạt v2 → hồ sơ mới dùng phiên bản hiệu lực, hồ sơ cũ giữ workflowId v1; bản v1 không sửa trực tiếp. | BR-09, BR-14 | TC-US-19 | workflows |
| US-20 | F-09 | Là Nhân viên, tôi muốn tìm mẫu thuộc phạm vi và lưu nháp để chuẩn bị đề nghị. | Mẫu ACTIVE phù hợp; tạo draft → DRAFT, dữ liệu giữ sau tải lại; truy cập draft của người khác → bị từ chối; sửa draft với version cũ → xung đột. | BR-06, BR-15 | TC-US-20 | requests |
| US-21 | F-09 | Là Nhân viên, tôi muốn gửi hồ sơ hợp lệ để khởi tạo quy trình. | Hồ sơ có trường bắt buộc, kiểu đúng và workflow hiệu lực; gửi → round=1, lưu submission, chọn workflowId, sinh step run/task hoặc BLOCKED; thiếu dữ liệu → không gửi. | BR-14, BR-15, BR-16 | TC-US-21 | requests |
| US-22 | F-09 | Là Nhân viên, tôi muốn quản lý tài liệu đính kèm để lưu bằng chứng mỗi vòng. | Đính kèm A ở vòng 1; bổ sung B và lưu vòng 2 → vòng 1 vẫn tải đúng A, vòng 2 liên kết tập tài liệu của vòng mới; tải file ngoài quyền → từ chối. | BR-17 | TC-US-22 | request-attachments |
| US-23 | F-09 | Là Nhân viên, tôi muốn hủy hồ sơ khi được phép để dừng đề nghị không còn cần. | Hồ sơ DRAFT hoặc PENDING, đúng chủ sở hữu → CANCELLED, nhiệm vụ còn mở đóng; hồ sơ NEEDS_REVISION, đã kết thúc hoặc người khác → từ chối. | BR-15, BR-18 | TC-US-23 | requests |
| US-24 | F-10 | Là Người phê duyệt, tôi muốn xem và phê duyệt nhiệm vụ được giao để xử lý đề nghị. | Nhiệm vụ PENDING đúng phân công, hồ sơ PENDING đúng vòng; approve → trạng thái task APPROVED, audit, tổng hợp; task cũ/khác người → từ chối. | BR-05, BR-13, BR-19 | TC-US-24 | approval-tasks |
| US-25 | F-10 | Là Người phê duyệt, tôi muốn từ chối nhiệm vụ và nêu lý do để ghi nhận quyết định rõ ràng. | Có quyền từ chối với task PENDING; gửi lý do hợp lệ → REJECTED, tổng hợp theo ALL/ANY; thiếu quyền hoặc lý do không hợp lệ → từ chối. | BR-13, BR-19 | TC-US-25 | approval-tasks |
| US-26 | F-10 | Là Người phê duyệt, tôi muốn yêu cầu bổ sung hồ sơ để nhận đủ thông tin. | Task hợp lệ, lý do bổ sung; thực hiện → NEEDS_REVISION, bước REVISION_REQUESTED, đóng nhiệm vụ chờ của vòng, giữ quyết định cũ. | BR-18, BR-19, BR-20 | TC-US-26 | approval-tasks |
| US-27 | F-09/F-10 | Là Nhân viên, tôi muốn gửi lại hồ sơ bổ sung để tiếp tục theo đúng phiên bản. | NEEDS_REVISION vòng 1, đổi giá trị qua ngưỡng; gửi lại → round=2, cùng workflowId/templateVersion, đánh giá lại từ đầu theo submission vòng 2; dữ liệu vòng 1 bất biến. | BR-14, BR-17, BR-20 | TC-US-27 | requests |
| US-28 | F-10 | Là Người phê duyệt, tôi muốn xử lý an toàn khi thao tác trùng để không ghi hai quyết định. | Gửi đồng thời hai quyết định cho cùng task; tối đa một update và một audit; retry cùng nội dung có thể trả kết quả cũ, quyết định khác bị xung đột; không tạo bước trùng. | BR-19, BR-21 | TC-US-28 | approval-inbox.repository |
| US-29 | F-10 | Là Người vận hành, tôi muốn nhận diện bước không có người duyệt hợp lệ để không bỏ qua phê duyệt bắt buộc. | ALL có quy tắc không giải được hoặc không có ứng viên; ANY không có ứng viên → BLOCKED, có lý do, không tự thông qua; ANY có ít nhất một ứng viên hợp lệ → tạo task. | BR-12, BR-16 | TC-US-29 | workflow-approver-resolver |
| US-30 | F-11 | Là Người phê duyệt, tôi muốn ủy quyền có phạm vi, thời hạn và thu hồi để đảm bảo xử lý khi vắng mặt. | Ủy quyền hợp lệ từ A tới B, thời điểm trong hiệu lực và đúng phạm vi → B được xử lý theo chính sách; ngoài hiệu lực, tự duyệt, sai phạm vi hoặc sau thu hồi → không được; audit ghi người thao tác thực tế. | BR-22 | TC-US-30 | Khoảng trống backend |
| US-31 | F-11 | Là Người vận hành có quyền, tôi muốn chuyển giao nhiệm vụ hợp lệ để xử lý khi người được giao không còn phù hợp. | Task PENDING, người nhận đủ quyền và không phải người gửi → chuyển quyền xử lý, ghi lý do/người chuyển; A không còn quyền, B có quyền; task kết thúc không chuyển được. | BR-22 | TC-US-31 | Khoảng trống backend |
| US-32 | F-12 | Là Người phê duyệt, tôi muốn xem thời hạn và nhận nhắc hạn để ưu tiên nhiệm vụ. | Task PENDING có dueAt/remindAt; tại remindAt trước dueAt → một thông báo đúng người trong ≤120s; chạy scheduler lại không trùng; task đã đóng không nhắc. | BR-11, BR-23 | TC-US-32 | approval-deadlines |
| US-33 | F-12 | Là Người quản lý, tôi muốn nhận thông báo chuyển cấp để phát hiện việc quá hạn. | Task còn PENDING tại dueAt có escalationAssignment đủ quyền → thông báo quá hạn ≤120s đúng người; không tự chuyển assignee hay tự phê duyệt; không trùng. | BR-23 | TC-US-33 | approval-deadlines |
| US-34 | F-12 | Là Nhân viên, tôi muốn xem và đánh dấu thông báo đã đọc để theo dõi biến động. | Thông báo của phân công hiện tại → hiển thị, đánh dấu readAt; thông báo của phân công khác → không được sửa/xem. | BR-05, BR-23 | TC-US-34 | notifications |
| US-35 | F-13 | Là Nhân viên và người phê duyệt, tôi muốn xem hồ sơ, tiến trình và hộp việc để biết trạng thái và trách nhiệm. | Hồ sơ có nhiều bước, vòng và task → hiển thị đúng bước/người chịu trách nhiệm hoặc BLOCKED; lọc hộp việc đúng phân công; người không liên quan không truy cập. | BR-05, BR-16, BR-24 | TC-US-35 | requests; approval-tasks |
| US-36 | F-13 | Là Người có quyền audit, tôi muốn tra cứu lịch sử quyết định và sự kiện để giải trình nghiệp vụ. | Quyết định có audit chứa task, request, actor, time, event; truy ngược step run/round và comment; không có API sửa/xóa quyết định; người trái quyền không truy cập. | BR-19, BR-24 | TC-US-36 | requests/audit-logs |
| US-37 | F-13 | Là Nhân viên và người phê duyệt, tôi muốn trao đổi liên quan đến hồ sơ để làm rõ nội dung. | Trao đổi hoặc nhận xét gắn hồ sơ đúng đối tượng và thời điểm, người có quyền xem được; người ngoài phạm vi không xem/ghi; tối thiểu lưu lý do quyết định; trao đổi độc lập cần xác nhận. | BR-24 | TC-US-37 | Khoảng trống trao đổi độc lập |
| US-38 | F-14 | Là Lãnh đạo, tôi muốn xem dashboard, KPI và điểm chậm theo phạm vi để giám sát xử lý. | Bộ seed có kết quả biết trước; số hồ sơ từng trạng thái, số quá hạn, thời gian xử lý và bước tồn đọng đúng 100%; đổi lọc/phạm vi → tổng đúng, không rò dữ liệu. | BR-05, BR-25 | TC-US-38 | dashboard; operations |
| US-39 | F-14 | Là Người được cấp quyền, tôi muốn in/lưu PDF và xuất danh sách CSV để lưu và phân tích hồ sơ. | Hồ sơ có revision, trường và quyết định → bản in/PDF đúng vòng và dữ liệu; CSV đúng bộ lọc/quyền, mã hóa tiếng Việt, không xuất bản ghi ngoài phạm vi. | BR-24, BR-25 | TC-US-39 | requests/print; export cần kiểm chứng |
| US-40 | F-06/F-08/F-09/F-10 | Là Người cấu hình và nhân viên, tôi muốn vận hành ba quy trình mẫu trên cùng engine để kiểm chứng tính dùng chung. | Cấu hình mua sắm, nghỉ phép, công tác không sửa engine; mỗi mẫu gửi và xử lý tới trạng thái kết thúc đúng kịch bản, lưu dữ liệu và nhật ký. | BR-06, BR-09, BR-13, BR-14 | TC-US-40 | form-templates; workflows; requests |

## 6. Yêu cầu phi chức năng

Các ngưỡng giữ nguyên dự thảo Mẫu 4B (Bảng 1.8). P95 tính trên tất cả yêu cầu thuộc kịch bản đo, không bỏ mẫu lỗi để làm đẹp kết quả; lỗi âm đúng kỳ vọng không tính là lỗi ngoài dự kiến. Ghi máy chủ, phiên bản, seed, thời gian đo, warm-up và số mẫu. Chưa có kết quả thực đo.

| Mã | Nhóm | Yêu cầu định lượng | Cách đo / minh chứng | Test case |
| --- | --- | --- | --- | --- |
| NFR-01 | Hiệu năng truy vấn | P95 API danh sách tối đa 50 hồ sơ ≤ 2 giây; ≥1.000 hồ sơ mẫu, 10 VU đồng thời. | Load test; ghi route, dữ liệu, P95, số mẫu, cấu hình. | TC-NFR-01 |
| NFR-02 | Hiệu năng xử lý | P95 API gửi hoặc phê duyệt ≤ 2 giây, 10 VU, quy trình đại diện; không tính truyền tệp/email. | Load test submit/approve; mỗi VU dùng hồ sơ/task riêng. | TC-NFR-02 |
| NFR-03 | Ổn định | 10 VU liên tục 10 phút; lỗi ngoài dự kiến ≤ 1%. | Tổng lỗi ngoài dự kiến / số request ×100%; lưu log. | TC-NFR-03 |
| NFR-04 | Bảo mật | 100% kịch bản trái quyền bị từ chối; 0 secret/khóa API lộ trong scan nghiệm thu. | Authorization test, secret scan; gồm tự duyệt/IDOR/hết hạn. | TC-NFR-04 |
| NFR-05 | Toàn vẹn | 0 quyết định hợp lệ thứ hai/task; 0 giao dịch mất nhất quán trong danh mục kiểm thử. | Concurrency và rollback test; đối chiếu DB trước/sau. | TC-NFR-05 |
| NFR-06 | Kịp thời | 100% sự kiện nhắc hạn/chuyển cấp đủ điều kiện ghi nhận ≤120 giây. | Đo createdAt − thời điểm đủ điều kiện; chạy scheduler thật. | TC-NFR-06 |

## 7. Từ điển dữ liệu

Phụ lục `ORVA_Tu_dien_du_lieu.md` liệt kê toàn bộ trường vật lý và enum trích trực tiếp 10 tệp Prisma; xem SDD cho ERD và ràng buộc xuyên thực thể. Dữ liệu JSONB có cấu trúc nghiệp vụ bổ sung trong SDD.

## 8. Kịch bản minh họa (dữ liệu kiểm thử đề xuất)

| Mẫu | Dữ liệu nhập | Cấu hình mẫu | Kỳ vọng |
| --- | --- | --- | --- |
| Mua sắm | amount=9.999.999 / 10.000.000 / 10.000.001 VND, category | B1 quản lý trực tiếp; B2 tài chính ALL khi amount ≥ 10 triệu; B3 lãnh đạo nếu amount > 10 triệu | Dưới ngưỡng chỉ B1; bằng ngưỡng B1+B2; trên ngưỡng B1+B2+B3. |
| Nghỉ phép | startDate, endDate, loại phép; số ngày ví dụ 2/3/4 | B1 quản lý; B2 nhân sự khi số ngày ≥3; kiểm tra ngày kết thúc không trước ngày bắt đầu | 2 ngày bỏ B2, 3/4 chạy B2; dữ liệu ngày sai không gửi. |
| Công tác | destination, estimatedCost, overnight | B1 quản lý; B2 tài chính ANY khi estimatedCost ≥5 triệu OR overnight=true | Không điều kiện nào đúng thì bỏ B2; một hoặc cả hai đúng thì chạy B2, một đồng ý là qua. |

Ngưỡng trên chỉ là fixture kiểm thử có thể cấu hình, không phải quy định thực tế của mọi doanh nghiệp. Kịch bản phải chạy cùng một mô-đun engine.

## 9. Truy vết nghiệm thu

| Mã metric | Yêu cầu / test liên kết |
| --- | --- |
| KPI-01 | US-40; TC-US-40 |
| KPI-02 | US-20, US-21; đo thời gian trung bình ≤5 phút |
| KPI-03 | US-29, US-35; 100% trạng thái/bước/người hoặc lý do đúng |
| KPI-04 | US-24–28, US-36; 100% quyết định truy vết |
| KPI-05 | US-32–33; 100% nhận diện đúng quá hạn |
| KPI-06 | US-38; 100% chỉ số đúng |
| BRM-01 | US-15, US-18 |
| BRM-02 | US-16–18, US-24–25, US-29 |
| BRM-03 | US-13, US-19, US-21 |
| BRM-04 | US-28; NFR-05 |
| BRM-05 | US-22, US-26–27 |
| BRM-06 | US-07–08, US-16, US-24, US-30–31; NFR-04 |
| BRM-07 | US-28; NFR-05 |
| BRM-08 | US-32–33; NFR-06 |


Cách tính TC2.1: 40/40 story có AC = 100% về cấu trúc tài liệu; 6 NFR định lượng; việc đạt AC hoặc đạt rubric phải căn cứ chạy test, đối chiếu mã và GVHD/hội đồng xác nhận. Chương 6 sử dụng mã TC-US-xx, TC-NFR-xx trong danh mục test đi kèm.

## 10. Nguồn baseline

Rubric_TLCN_KLTN_v2.docx.pdf, tr.4–5, 13, 17; BaoCao-Mau-ThayPhung.docx, Chương 3–4; 23110259_23110291_TLCN_W11.docx; 23110259_23110291_TLCN_Pham_vi_thuc_hien_fix_1.md; tinh_cap_thiet_va_muc_tieu_de_tai.md; dự thảo 23110259_23110291_TLCN_San_pham_cam_ket_va_Metric.md, Bảng 1.4–1.8; mã nguồn Apro baseline nêu trên. Không thay đổi phạm vi đã đăng ký.
