# Kiểm thử hiệu năng Apro bằng k6

Chạy từ thư mục backend trên máy phát triển đã cài Node.js 24, npm, Git, k6 (đã thử với v2.4.0), PostgreSQL và các thư viện của backend. Cần Prisma Client đã được tạo cho schema hiện tại. Khi k6.exe chưa nằm trong PATH, đặt biến môi trường K6_BIN bằng đường dẫn tuyệt đối đến tệp thực thi.

```powershell
npm run test:performance
```

Lệnh build lại NestJS, đọc địa chỉ PostgreSQL của Apro từ .env và chỉ chấp nhận 127.0.0.1 trên cổng 5434 với đường dẫn /apro. Tài khoản PostgreSQL cần quyền tạo database. Trình chạy kết nối database quản trị postgres, tạo riêng apro_ciood_qa_k6_<mã ngẫu nhiên> và triển khai migration vào đó. Backend QA lắng nghe trên cổng localhost do hệ điều hành chọn. Quá trình dọn dẹp đóng ứng dụng, xóa database mới tạo và dữ liệu phiên tạm. Nếu tiến trình bị cưỡng bức dừng, kiểm tra đúng tên database đã in ở đầu lượt chạy trước khi dọn dẹp.

## Kịch bản

- Tạo 20 tài khoản CiooD, 10 phiên bản độc lập của quy trình đề nghị mua thiết bị có hai trường bắt buộc và một bước duyệt theo phân công. Chọn người gửi trong phạm vi của từng người duyệt. Dùng API gửi 1.000 hồ sơ, xác nhận 100 nhiệm vụ chờ cho mỗi người duyệt và 50 hồ sơ trả về cho mỗi tài khoản đọc.
- Sau khi chuẩn bị và đăng nhập, duy trì 10 VU trong 600 giây. Mỗi VU luân phiên các phiên đọc, gửi và duyệt đã xác thực. Tài khoản đọc thuộc nhóm người duyệt và tách khỏi nhóm gửi để duy trì đúng kích thước danh sách. Mỗi vòng đọc một lần, gửi một đề nghị, duyệt một nhiệm vụ riêng từ dữ liệu nền rồi đọc thêm năm lần cách nhau một giây. Nghỉ thêm một giây trước vòng sau. Tối đa 100 vòng mỗi VU. Cho phép vòng cuối hoàn tất trong 15 giây.
- TC-NFR-01 đo GET /requests/submitted và kiểm tra 50 mã hồ sơ khác nhau. Kích thước danh sách được kiểm soát bằng dữ liệu, API hiện chưa phân trang.
- TC-NFR-02 đo riêng POST /requests/submit (201, PENDING) và POST /approval-tasks/{id}/approve (200, đúng hồ sơ, nhiệm vụ và hồ sơ APPROVED). Không có tệp hoặc gửi email. Mỗi P95 tính trên toàn bộ mẫu của API tương ứng bằng thời gian gửi, chờ và nhận phản hồi của k6, ngưỡng tối đa 2.000 ms.
- TC-NFR-03 tính tỷ lệ yêu cầu sai mã HTTP, quá hạn hoặc sai kết quả nghiệp vụ trên toàn bộ yêu cầu trong kịch bản, ngưỡng tối đa 1%. Không đưa đăng nhập và tạo dữ liệu vào mẫu đo.

## Kết quả

Xem reports/qa/apro_ciood_qa_k6_<mã>/ gồm environment.json, samples.json (mỗi dòng là một bản ghi JSON), summary.json và validation.json. So sánh số hồ sơ tăng với số lần gửi thành công và số hồ sơ APPROVED với số lần duyệt thành công. Kết quả áp dụng cho tải nội bộ và quy trình trên. Báo cáo k6 có thể chứa đường dẫn cục bộ. Không chia sẻ .env, khóa tạo tài khoản hoặc phiên đăng nhập.
