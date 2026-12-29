# Apro

Apro hỗ trợ thiết kế biểu mẫu, lập hồ sơ và phê duyệt nội bộ. Hệ thống gồm giao diện Next.js, máy chủ NestJS và cơ sở dữ liệu PostgreSQL.

## Cấu trúc và tài liệu

| Thư mục | Nội dung |
| --- | --- |
| [frontend](frontend/README.md) | Các trang trong `app`, giao diện nghiệp vụ trong `features` và hướng dẫn kiểm thử trình duyệt. |
| [backend](backend/README.md) | Mô-đun nghiệp vụ trong `src`, cấu hình gửi thư và dịch vụ AI. |
| [backend/prisma](backend/prisma) | Lược đồ dữ liệu, lịch sử thay đổi cấu trúc và các tập lệnh tạo dữ liệu mẫu. |
| [backend/test](backend/test/README.md) | Kịch bản và hướng dẫn kiểm thử máy chủ. |

## Cài đặt cục bộ

Cần Node.js 24, npm, Git và Docker có Docker Compose. Mở thư mục gốc của bản mã bàn giao. Chuẩn bị hai cửa sổ dòng lệnh để chạy đồng thời máy chủ và giao diện. Khởi động Docker trước khi chạy lệnh đầu tiên.

Kiểm tra phiên bản bằng `node --version`, `npm --version` và `docker compose version`. Dùng cơ sở dữ liệu cục bộ riêng. Kiểm tra `DATABASE_URL` trước khi áp dụng thay đổi cấu trúc hoặc tạo dữ liệu mẫu.

### Máy chủ

Trong cửa sổ thứ nhất, từ thư mục `backend`, sao chép `.env.example` thành `.env` nếu chưa có tệp này. Giữ cấu hình localhost trong tệp mẫu khi chạy PostgreSQL và Mailpit bằng Docker Compose. Đặt mật khẩu riêng cho `SEED_USER_PASSWORD` và `SEED_PROVISIONING_PASSWORD` nếu chạy hai lệnh tạo dữ liệu mẫu. Các mật khẩu mẫu cần ít nhất 12 ký tự và tối đa 72 byte.

```sh
docker compose up -d --wait
npm ci
npx prisma migrate deploy
npx prisma generate
npm run build
npx prisma db seed
node --env-file=.env prisma/seed-provisioning.cjs
npm run start:prod
```

Hai lệnh tạo dữ liệu mẫu cần chạy sau bước biên dịch vì sử dụng Prisma Client trong `dist`. Có thể bỏ qua cả hai nếu đã có dữ liệu và tài khoản hợp lệ. Tập lệnh provisioning tạo các tài khoản mẫu `admin@example.test` và `member@example.test`. Mật khẩu được lấy từ `SEED_PROVISIONING_PASSWORD` khi tạo tài khoản lần đầu. Chạy lại tập lệnh với giá trị mới sẽ giữ nguyên mật khẩu của hai tài khoản đã tồn tại.

### Giao diện

Trong cửa sổ thứ hai, từ thư mục `frontend`, sao chép `.env.example` thành `.env.local` nếu chưa có tệp này và đặt `APRO_API_URL=http://127.0.0.1:3002`.

```sh
npm ci
npm run dev -- --hostname 127.0.0.1 --port 3000
```

### Kiểm tra sau cài đặt

1. Mở [điểm kiểm tra của NestJS](http://127.0.0.1:3002/health/db). Kết quả mong đợi là `{"status":"ok"}`. Nếu nhận mã 503, kiểm tra `docker compose ps` trong `backend` và đối chiếu `DATABASE_URL` với cổng PostgreSQL 5434 trên máy cục bộ.
2. Mở [điểm kiểm tra qua Next.js](http://127.0.0.1:3000/api/health/db). Kết quả phải giống bước 1. Nếu chỉ bước này lỗi, kiểm tra `APRO_API_URL` và khởi động lại giao diện.
3. Mở [trang đăng nhập](http://127.0.0.1:3000/login), đăng nhập bằng tài khoản đã tạo và kiểm tra trang Tổng quan. Nếu đổi cổng giao diện, cập nhật cả `APP_LOGIN_URL` trong `backend/.env`.

### Cấu hình bổ sung và dừng ứng dụng

- Để thử khôi phục mật khẩu, đặt `PASSWORD_RESET_OTP_SECRET` thành chuỗi ngẫu nhiên 64 ký tự hệ thập lục phân. Xem thư thử tại [Mailpit](http://127.0.0.1:8025) qua dịch vụ SMTP cục bộ trên cổng 1025.
- Để thử chức năng AI, cấu hình `GEMINI_API_KEY` và kiểm tra `GEMINI_FORM_MODEL` trong `backend/.env`. Khởi động lại máy chủ sau khi đổi cấu hình. Giữ khóa và mật khẩu ngoài kho mã.
- Nhấn Ctrl+C ở mỗi cửa sổ để dừng ứng dụng. Chạy `docker compose stop` trong `backend` để dừng PostgreSQL và Mailpit, giữ lại dữ liệu. Khi chạy lại, khởi động Docker Compose rồi chạy lệnh khởi động từng ứng dụng.

## Kiểm tra mã nguồn

- Giao diện có `npm run lint`, `npm run typecheck` và `npm test`. Xem thêm [hướng dẫn giao diện](frontend/README.md) cho kiểm thử trình duyệt.
- Máy chủ có `npm test` và các bộ kiểm thử tích hợp. Xem [hướng dẫn máy chủ](backend/README.md), [kiểm thử máy chủ](backend/test/README.md) và [kiểm thử hiệu năng bằng k6](backend/test/performance/README.md).

## Triển khai staging

Workflow GitHub Actions trên nhánh `staging` thực hiện build, phân tích tĩnh, kiểm thử hồi quy, quét bảo mật, đóng gói Docker và triển khai. Frontend và backend được lấy từ GitHub Container Registry theo digest. Quy trình chạy kiểm tra quay lui trên môi trường cô lập trước khi triển khai và kiểm tra kết nối cơ sở dữ liệu sau khi cập nhật dịch vụ.

### Sơ đồ triển khai trên môi trường staging

```mermaid
flowchart LR
    U["Trình duyệt"] -->|"HTTPS · staging.aproapro.cv"| W["Next.js"]
    W -->|"Chuyển tiếp /api/*"| A["NestJS"]
    A -->|"Prisma"| D[("PostgreSQL")]
```

Next.js chuyển tiếp yêu cầu đến địa chỉ `APRO_API_URL` sau khi bỏ tiền tố `/api`. NestJS kiểm tra quyền, xử lý nghiệp vụ và truy cập PostgreSQL qua `DATABASE_URL`. Sau triển khai, tập lệnh kiểm tra [trang đăng nhập](https://staging.aproapro.cv/login) và xác nhận [kết nối cơ sở dữ liệu](https://staging.aproapro.cv/api/health/db) trả về trạng thái `ok`.

- [Môi trường staging](https://staging.aproapro.cv)
- [Workflow build, kiểm thử và triển khai](https://github.com/ChauKimLuong/Apro/blob/staging/.github/workflows/staging.yml)
- [Workflow quay lui](https://github.com/ChauKimLuong/Apro/blob/staging/.github/workflows/rollback.yml)
