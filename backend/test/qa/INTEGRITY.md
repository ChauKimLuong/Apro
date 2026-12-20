# NFR-05 · Toàn vẹn giao dịch

Từ thư mục backend, chạy `npm run test:integrity` với cấu hình QA cục bộ giống F-10. Cần PostgreSQL trên 127.0.0.1 cổng 5434, Node.js, các phụ thuộc của backend và frontend, Prisma Client và Chrome cho các ca giao diện. Lệnh build lại backend, tạo database QA riêng, chạy bộ F-10 và xóa database đã tạo khi kết thúc. Các phép đo mở rộng chỉ bật khi chạy với tùy chọn --integrity cho nhóm 10.

## AC-28.1 và BRM-04

Chạy 10 lần cho mỗi cặp duyệt và từ chối, duyệt và trả sửa, từ chối và trả sửa, duyệt hai lần. Mỗi lần dùng một hồ sơ mới và một nhiệm vụ đang chờ. Một kết nối PostgreSQL độc lập giữ khóa dòng hồ sơ. Hai lệnh POST được gửi song song, luân phiên thứ tự gửi giữa các lượt. Kiểm tra hai phiên PostgreSQL chờ khóa trước khi nhả khóa. Giao dịch giữ khóa chỉ đọc dữ liệu.

Với hai quyết định khác nhau, đúng một yêu cầu thành công. Với hai yêu cầu duyệt cùng nội dung, hệ thống được thiết kế để trả lại kết quả đã ghi. Kiểm tra cả hai phản hồi cùng trỏ tới một nhiệm vụ. Trong cả hai trường hợp, đối chiếu đúng một quyết định, một lần chuyển trạng thái đã commit qua trigger quan sát, một sự kiện quyết định và một thông báo kết quả. Đối chiếu người xử lý, bước, hồ sơ và dữ liệu lần gửi.

## AC-28.2 và BRM-07

Chạy 5 lần tại mỗi điểm ghi nhật ký quyết định, tạo nhiệm vụ bước kế tiếp và ghi thông báo kết quả. Trigger QA chỉ gây lỗi đối với hồ sơ đang kiểm tra. Sequence QA xác nhận trigger thực sự được gọi ngay cả khi giao dịch bị hủy. Dỡ trigger gây lỗi trước khi đọc lại dữ liệu.

Chỉ đánh giá đạt khi có HTTP 500 dự kiến, tín hiệu gây lỗi và dữ liệu trước sau giống nhau ở sáu bảng requests, request_submissions, workflow_step_runs, approval_tasks, audit_logs và notifications. Không được có chuyển trạng thái đã commit. Không tính lỗi 500 không rõ nguyên nhân là rollback thành công.

## Minh chứng

Thư mục reports/qa của lượt chạy chứa execution.json, observations.json, báo cáo F-10 và năm tệp integrity-TC-US-28-*.json. Chỉ số NFR-05 tính trên 55 lượt mở rộng, tách khỏi kết quả của các ca hồi quy. Số lần lặp là lựa chọn của kịch bản QA. Không suy rộng kết quả cho mọi mức tải và mọi điểm lỗi có thể có.
