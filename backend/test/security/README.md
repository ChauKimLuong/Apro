# NFR-04 · Quyền truy cập và quét bí mật

Chạy tại thư mục backend trên môi trường QA của Apro, với PostgreSQL cục bộ và Mailpit. Cần các bộ dữ liệu QA F-01, F-02, F-03 đã thiết lập, Prisma Client, Chrome và Gitleaks 8.30.1. Đặt GITLEAKS_BIN nếu công cụ chưa nằm trong PATH.

1. Chạy lần lượt npm run test:f01:report, npm run test:f02:report, npm run test:f03:report và npm run test:qa:report. Lưu đường dẫn bốn thư mục kết quả. Chỉ dùng báo cáo của cùng bản dựng. Chờ tiến trình giao diện dọn xong thư mục tạm.
2. Chạy node test/security/scan.cjs. Công cụ quét bản sao các tệp đang theo dõi và tệp mới đủ điều kiện đưa vào Git, sau đó quét lịch sử các tham chiếu Git có trên máy. Dùng luật mặc định, không dùng baseline, không bỏ qua chú thích cho phép. Mã 42 báo có cảnh báo cần kiểm tra. Đầu ra lưu thông tin vị trí, không lưu nội dung khớp. Không chia sẻ tệp .env, nhật ký thô chưa kiểm tra hoặc khóa bí mật.
3. Chạy lệnh sau, thay từng đối số bằng đường dẫn tương ứng.

```text
node test/security/verify.cjs SCAN_DIR F01_DIR F02_DIR F03_DIR QA_DIR
```

Đọc result.json trong SCAN_DIR. Mỗi mã ca trực tiếp thử hành động trái quyền chỉ được tính một lần. Một số ca kiểm tra nhiều yêu cầu. Ba ca về phân công người duyệt và lọc báo cáo được đánh giá riêng. Các điều kiện từ chối căn cứ trên assertion trong Jest, quan sát HTTP và dữ liệu sau thao tác trong từng ca. HTTP 404 có thể được dùng để ẩn tài nguyên ngoài quyền. Ca thiếu ngữ cảnh yêu cầu HTTP 400.

Đối chiếu thủ công mọi cảnh báo trước khi kết luận. Riêng liên kết huy hiệu CircleCI trong README, mã kiểm tra từng dòng với tài liệu đi kèm bốn gói NestJS đã cài. Chỉ phân loại khi xác nhận đúng nguồn gốc, giữ số cảnh báo thô trong báo cáo. Kết quả quét giới hạn ở mã nguồn và lịch sử Git cục bộ. Tệp bị Git bỏ qua, máy chủ triển khai và các kênh trao đổi bên ngoài nằm ngoài phạm vi này.
