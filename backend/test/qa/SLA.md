# NFR-06 · Độ trễ thông báo SLA

Tại backend, chạy `npm run test:sla` trên môi trường QA của F-12. Cần Node.js, Chrome, Prisma Client, các thư viện của backend và frontend, PostgreSQL cục bộ trên 127.0.0.1 cổng 5434 và quyền tạo database. Trình chạy build lại NestJS, cấp database riêng, triển khai migration, tạo dữ liệu QA và dọn database sau khi chạy. Kết quả được lưu trong reports/qa ở thư mục của lượt chạy F-12.

## Phạm vi đo

Bộ F-12 kiểm tra mốc hạn qua nửa đêm, trường hợp trước, đúng và sau hạn, nhắc, chuyển cấp và quyền nhận thông báo. Các phép thử biên dùng đồng hồ kiểm thử. Lệnh test:sla bổ sung một phép đo với đồng hồ thật trong TC-US-33-05. Mẫu số của NFR-06 chỉ lấy từ phép đo mở rộng để tránh cộng trùng hoặc trộn dữ liệu mô phỏng.

Bật cách tính thời gian liên tục trong môi trường QA. Tạo nhiệm vụ bằng API, đặt SLA hai phút và nhắc trước một phút để quan sát cả hai mốc trong một lần chạy. Duy trì chu kỳ 60 giây của ApprovalDeadlinesScheduler, không chỉnh trực tiếp mốc hạn của 12 nhiệm vụ được đo. Ba đợt nộp cách nhau khoảng 20 giây. Mỗi đợt có bốn nhiệm vụ giao cho Dũng và cấu hình Lan nhận thông báo quá hạn. Hai nhiệm vụ đối chứng gồm một việc đã duyệt trước mốc nhắc và một việc không cấu hình người nhận chuyển cấp hoặc mốc nhắc.

## Đánh giá

Với mỗi nhiệm vụ đủ điều kiện, đối chiếu đúng một APPROVAL_REMINDER cho người được giao và đúng một APPROVAL_OVERDUE cho người được cấu hình. Lấy notifications.created_at trừ approval_tasks.remind_at hoặc approval_tasks.due_at, tính bằng mili giây. Ngưỡng là từ 0 đến 120.000 ms, áp dụng cho từng sự kiện. Đối chiếu thêm thời điểm PostgreSQL thực thi trigger AFTER INSERT bằng clock_timestamp() và kiểm tra nhiệm vụ giữ nguyên phân công. Trigger chỉ ghi dữ liệu quan sát trong database QA. Hai nhiệm vụ đối chứng không được sinh thông báo SLA.

Tiếp tục quan sát qua các chu kỳ sau hạn để phát hiện lặp. Xem sla.json để truy vết nhiệm vụ, người nhận, dấu thời gian UTC, kết quả đọc lại và độ lệch đồng hồ ước tính. Kiểm tra bản ghi thông báo trong ứng dụng. Thời gian hiển thị trên trình duyệt và thời gian nhận email nằm ngoài phép đo.
