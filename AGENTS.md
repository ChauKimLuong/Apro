# Chạy Apro để test CiooD

Khi người dùng yêu cầu chạy dự án trong repo này, dùng lại dữ liệu demo CiooD và địa chỉ `http://127.0.0.2:3144/` để trình duyệt có thể dùng dữ liệu đăng nhập đã lưu.

- Trong `backend`, khởi động PostgreSQL và Mailpit bằng `docker compose up -d --wait` nếu cần. Dùng `backend/.env` với `DATABASE_URL` trỏ đến DB cục bộ `apro_ciood_chuong5` trên cổng `5434`. Chạy backend trên cổng `3002` bằng `npm run start:prod` sau khi build nếu cần.
- Trong `frontend`, giữ `APRO_API_URL=http://127.0.0.1:3002` trong `.env.local` và chạy `npm run dev -- --hostname 127.0.0.2 --port 3144`.
- Kiểm tra `http://127.0.0.2:3144/api/health/db`. Tái sử dụng DB demo hiện có để giữ các tài khoản `@ciood.test` và dữ liệu kiểm thử.
