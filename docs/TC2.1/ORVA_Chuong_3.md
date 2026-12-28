# CHƯƠNG 3. PHÂN TÍCH NGHIỆP VỤ VÀ ĐẶC TẢ YÊU CẦU

ORVA giải quyết bài toán quản lý đề nghị nội bộ cho một doanh nghiệp trên cơ chế cấu hình biểu mẫu và quy trình dùng chung. Chương này trình bày quy trình nghiệp vụ, quy tắc xử lý, yêu cầu chức năng và phi chức năng cùng mô hình dữ liệu nghiệp vụ. SRS đầy đủ, SDD và danh mục kiểm thử được nộp trong hồ sơ minh chứng TC2.1. Các ngưỡng định lượng là mục tiêu nghiệm thu theo bản cam kết đề xuất, không phải số liệu đã đạt.

## 3.1. MÔ HÌNH QUY TRÌNH NGHIỆP VỤ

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
 E -- Có --> F["HT: tạo submission, mở bước đầu vô điều kiện"] --> G{Còn bước?}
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

## 3.2. QUY TẮC NGHIỆP VỤ

Bảng 3.1. Quy tắc nghiệp vụ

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
| BR-09 | Workflow có version riêng theo revision biểu mẫu; các bước tuần tự theo stepIndex duy nhất; sửa cấu hình qua DRAFT, chỉ kích hoạt cấu hình hợp lệ. |
| BR-10 | Điều kiện từng bước dùng ALL (AND) hoặc ANY (OR); điều kiện rỗng là bước vô điều kiện; sai điều kiện thì SKIPPED, không tạo task. Toán tử phải tương thích kiểu trường. |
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


## 3.3. YÊU CẦU CHỨC NĂNG

Hệ thống gồm 14 nhóm chức năng cam kết, được phân rã thành 40 user story. Mỗi story có điều kiện chấp nhận và mã test tương ứng. Bảng 3.2 trình bày các yêu cầu đại diện cho đủ 14 nhóm; SRS liệt kê toàn bộ story và các trường hợp âm, biên. Acceptance criteria sử dụng dạng điều kiện ban đầu → thao tác → kết quả kỳ vọng.

Bảng 3.2. User story và tiêu chí chấp nhận tiêu biểu

| Mã | User story | Acceptance criteria | Test case |
| --- | --- | --- | --- |
| US-01 (F-01) | Là Nhân viên, tôi muốn đăng nhập, đăng xuất và quản lý phiên để truy cập an toàn. | Có tài khoản ACTIVE; nhập đúng mật khẩu → phiên hợp lệ, /auth/me trả đúng tài khoản; sai mật khẩu hoặc tài khoản khóa → từ chối; sau đăng xuất hoặc hết hạn, phiên không dùng lại được. | TC-US-01 |
| US-04 (F-02) | Là Quản trị viên, tôi muốn quản lý cây đơn vị để phản ánh cơ cấu tổ chức. | Có quyền quản lý; thêm phòng ban thuộc công ty, nhóm thuộc phòng → cây phản ánh đúng; tạo quan hệ vòng hoặc cha không hợp lệ → từ chối. | TC-US-04 |
| US-07 (F-03) | Là Quản trị viên, tôi muốn gán, thu hồi vai trò và phạm vi để cấp quyền tối thiểu. | Cấp quyền trong đơn vị có hiệu lực → thao tác đúng phạm vi thành công; ngoài phạm vi, trước ngày hiệu lực, sau hết hạn hoặc thu hồi → từ chối. | TC-US-07 |
| US-09 (F-04) | Là Người thiết kế biểu mẫu, tôi muốn tạo biểu mẫu động và cấu hình trường để chuẩn hóa nhập liệu. | Thiết kế với TEXT, TEXTAREA, NUMBER, DATE, CHECKBOX, SELECT; lưu hợp lệ → hiển thị theo thứ tự; key trùng, chọn ngoài options hoặc dữ liệu sai kiểu → từ chối. | TC-US-09 |
| US-13 (F-05) | Là Người thiết kế biểu mẫu, tôi muốn tạo và ban hành revision mới để thay đổi mà không mất lịch sử. | Mẫu đang ACTIVE v1; tạo working draft v2 và ban hành → mẫu mới dùng v2, hồ sơ đã gửi v1 vẫn xem revision v1; hủy draft không sửa v1. | TC-US-13 |
| US-15 (F-06) | Là Người cấu hình quy trình, tôi muốn đặt điều kiện AND/OR và SLA để chỉ kích hoạt bước phù hợp. | Bước ALL/ANY điều kiện với trường NUMBER; dưới, bằng, trên ngưỡng và tổ hợp đúng → chạy/bỏ qua theo bảng chân trị; điều kiện sai kiểu hoặc SLA không hợp lệ → từ chối. | TC-US-15 |
| US-17 (F-07) | Là Người cấu hình quy trình, tôi muốn chọn ALL hoặc ANY để đúng chính sách tổng hợp. | Hai người A/B; ALL: hai đồng ý mới qua, một từ chối thì dừng; ANY: một đồng ý thì qua, hai từ chối mới dừng. Task dư đóng khi bước kết thúc. | TC-US-17 |
| US-19 (F-08) | Là Người cấu hình quy trình, tôi muốn tạo bản nháp và kích hoạt phiên bản mới để không làm đổi hồ sơ đang chạy. | Workflow v1 đang dùng; kích hoạt v2 → hồ sơ mới dùng phiên bản hiệu lực, hồ sơ cũ giữ workflowId v1; bản v1 không sửa trực tiếp. | TC-US-19 |
| US-21 (F-09) | Là Nhân viên, tôi muốn gửi hồ sơ hợp lệ để khởi tạo quy trình. | Hồ sơ có trường bắt buộc, kiểu đúng và workflow hiệu lực; gửi → round=1, lưu submission, chọn workflowId, sinh step run/task hoặc BLOCKED; thiếu dữ liệu → không gửi. | TC-US-21 |
| US-24 (F-10) | Là Người phê duyệt, tôi muốn xem và phê duyệt nhiệm vụ được giao để xử lý đề nghị. | Nhiệm vụ PENDING đúng phân công, hồ sơ PENDING đúng vòng; approve → trạng thái task APPROVED, audit, tổng hợp; task cũ/khác người → từ chối. | TC-US-24 |
| US-27 (F-09/F-10) | Là Nhân viên, tôi muốn gửi lại hồ sơ bổ sung để tiếp tục theo đúng phiên bản. | NEEDS_REVISION vòng 1, đổi giá trị qua ngưỡng; gửi lại → round=2, cùng workflowId/templateVersion, đánh giá lại từ đầu theo submission vòng 2; dữ liệu vòng 1 bất biến. | TC-US-27 |
| US-30 (F-11) | Là Người phê duyệt, tôi muốn ủy quyền có phạm vi, thời hạn và thu hồi để đảm bảo xử lý khi vắng mặt. | Ủy quyền hợp lệ từ A tới B, thời điểm trong hiệu lực và đúng phạm vi → B được xử lý theo chính sách; ngoài hiệu lực, tự duyệt, sai phạm vi hoặc sau thu hồi → không được; audit ghi người thao tác thực tế. | TC-US-30 |
| US-32 (F-12) | Là Người phê duyệt, tôi muốn xem thời hạn và nhận nhắc hạn để ưu tiên nhiệm vụ. | Task PENDING có dueAt/remindAt; tại remindAt trước dueAt → một thông báo đúng người trong ≤120s; chạy scheduler lại không trùng; task đã đóng không nhắc. | TC-US-32 |
| US-35 (F-13) | Là Nhân viên và người phê duyệt, tôi muốn xem hồ sơ, tiến trình và hộp việc để biết trạng thái và trách nhiệm. | Hồ sơ có nhiều bước, vòng và task → hiển thị đúng bước/người chịu trách nhiệm hoặc BLOCKED; lọc hộp việc đúng phân công; người không liên quan không truy cập. | TC-US-35 |
| US-38 (F-14) | Là Lãnh đạo, tôi muốn xem dashboard, KPI và điểm chậm theo phạm vi để giám sát xử lý. | Bộ seed có kết quả biết trước; số hồ sơ từng trạng thái, số quá hạn, thời gian xử lý và bước tồn đọng đúng 100%; đổi lọc/phạm vi → tổng đúng, không rò dữ liệu. | TC-US-38 |
| US-39 (F-14) | Là Người được cấp quyền, tôi muốn in/lưu PDF và xuất danh sách CSV để lưu và phân tích hồ sơ. | Hồ sơ có revision, trường và quyết định → bản in/PDF đúng vòng và dữ liệu; CSV đúng bộ lọc/quyền, mã hóa tiếng Việt, không xuất bản ghi ngoài phạm vi. | TC-US-39 |

## 3.4. YÊU CẦU PHI CHỨC NĂNG

Bảng 3.3. Yêu cầu phi chức năng định lượng

| Mã | Nhóm | Yêu cầu định lượng | Cách đo / minh chứng | Test case |
| --- | --- | --- | --- | --- |
| NFR-01 | Hiệu năng truy vấn | P95 API danh sách tối đa 50 hồ sơ ≤ 2 giây; ≥1.000 hồ sơ mẫu, 10 VU đồng thời. | Load test; ghi route, dữ liệu, P95, số mẫu, cấu hình. | TC-NFR-01 |
| NFR-02 | Hiệu năng xử lý | P95 API gửi hoặc phê duyệt ≤ 2 giây, 10 VU, quy trình đại diện; không tính truyền tệp/email. | Load test submit/approve; mỗi VU dùng hồ sơ/task riêng. | TC-NFR-02 |
| NFR-03 | Ổn định | 10 VU liên tục 10 phút; lỗi ngoài dự kiến ≤ 1%. | Tổng lỗi ngoài dự kiến / số request ×100%; lưu log. | TC-NFR-03 |
| NFR-04 | Bảo mật | 100% kịch bản trái quyền bị từ chối; 0 secret/khóa API lộ trong scan nghiệm thu. | Authorization test, secret scan; gồm tự duyệt/IDOR/hết hạn. | TC-NFR-04 |
| NFR-05 | Toàn vẹn | 0 quyết định hợp lệ thứ hai/task; 0 giao dịch mất nhất quán trong danh mục kiểm thử. | Concurrency và rollback test; đối chiếu DB trước/sau. | TC-NFR-05 |
| NFR-06 | Kịp thời | 100% sự kiện nhắc hạn/chuyển cấp đủ điều kiện ghi nhận ≤120 giây. | Đo createdAt − thời điểm đủ điều kiện; chạy scheduler thật. | TC-NFR-06 |


## 3.5. TỪ ĐIỂN DỮ LIỆU

Dữ liệu được phân thành nhóm tổ chức–quyền, định nghĩa biểu mẫu–quy trình, thực thi hồ sơ và vận hành. Bảng 3.4 trích thuộc tính của Request theo schema Prisma; từ điển đầy đủ trong phụ lục SRS. Hệ thống tách bản định nghĩa khỏi dữ liệu từng vòng gửi để bảo toàn lịch sử.

Bảng 3.4. Trích từ điển dữ liệu thực thể Request

| Thuộc tính (Prisma / DB) | Kiểu dữ liệu | Mô tả và ràng buộc |
| --- | --- | --- |
| id | UUID | PK, định danh hồ sơ |
| formTemplateId / form_template_id | UUID | FK ghép với templateVersion tới FormTemplateRevision |
| templateVersion / template_version | int | Phiên bản biểu mẫu, bắt buộc |
| draftVersion / draft_version | int | Mặc định 1, kiểm soát cập nhật nháp |
| currentRound / current_round | int | Mặc định 0, tăng sau mỗi lần gửi |
| workflowId / workflow_id | UUID? | FK ghép (workflowId, formTemplateId, templateVersion); null trước khi chốt quy trình |
| requesterAssignmentId / requester_assignment_id | UUID | FK EmployeeAssignment, người tạo theo phân công |
| status | enum request_status | DRAFT, PENDING, NEEDS_REVISION, APPROVED, REJECTED, CANCELLED; mặc định DRAFT |
| formData / form_data | JSONB | Dữ liệu hồ sơ, bắt buộc; kiểm tra theo revision |
| createdAt / created_at | timestamptz(6) | Thời điểm tạo, default now() |
| submittedAt / submitted_at | timestamptz(6)? | Thời điểm gửi |
| decidedAt / decided_at | timestamptz(6)? | Thời điểm kết thúc quyết định |

RequestSubmission lưu khóa (requestId, round), formData và submittedAt; WorkflowStepRun ghi kết quả từng bước, điều kiện và lý do BLOCKED; ApprovalTask ghi assignee, người quyết định, trạng thái, thời hạn, comment; AuditLog ghi sự kiện và actor. Khóa ghép, khóa ngoại và unique được trình bày trong SDD Chương 4.

**Kết luận chương:** Mô hình và yêu cầu cung cấp cơ sở để thiết kế kiến trúc, dữ liệu và kiểm thử ở các chương tiếp theo. Phạm vi và nhóm chức năng thống nhất với Mẫu 4B; các khoảng trống hiện thực được theo dõi trong SDD và báo cáo kiểm thử.
