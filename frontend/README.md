# Apro

Giao diện Next.js của Apro kết nối với máy chủ NestJS. Dùng Node.js 24 và npm. Xem [README của Apro](../README.md) để thiết lập chung và đối chiếu với cấu hình staging.

## Chạy local

Đặt `APRO_API_URL` trong `frontend/.env.local`. Với BE chung, dùng URL do đội Apro cấp. Với BE riêng, dùng `http://127.0.0.1:3002` và tạo `backend/.env` theo tài liệu bàn giao.

Trong `backend/`:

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

Trong `frontend/`:

```sh
npm ci
npm run dev -- --hostname 127.0.0.1 --port 3000
```

Trang chính ở `http://127.0.0.1:3000/login`. Bản QA dùng database riêng. Đặt `APRO_ENV=qa` khi chạy frontend kiểm thử để hiện nhãn trên trang đăng nhập.

## Kiểm thử

```sh
npm run build
npm test
npm run test:apro-browser
```

Ca browser dùng hai phiên Chrome cho Hà và Dũng. Script đọc mật khẩu seed từ `backend/.env` và dùng An tạo mẫu cùng quy trình trên backend test local. Chạy cả FE và BE trước khi kiểm thử. Có thể đổi địa chỉ hoặc trình duyệt qua `APRO_E2E_FE_URL`, `APRO_E2E_BE_URL` và `APRO_E2E_CHROME`.

| Màn | Nguồn dữ liệu |
| --- | --- |
| Đăng nhập, hồ sơ, mật khẩu | `/auth` và `/employee-assignments/me` cùng quyền theo phân công. |
| Tổng quan, Đơn từ, Hộp phê duyệt | `/form-templates/active`, `/requests` và `/approval-tasks`. |
| Chuông và thông báo | `GET /notifications` mỗi 5 giây khi tab hiển thị và `PATCH /notifications/:id/read`. |
| Cơ cấu tổ chức, Nhân sự & phân công, Vai trò & quyền | `/organization`, `/employees`, `/users`, `/employee-assignments` và `/system-roles`. |
| Mẫu, kiểm duyệt, quy trình | `/form-templates` và `/workflows`. |
| Nhật ký | Nhập ID đơn để đọc `GET /requests/:id/audit-logs` theo quyền của phân công. |

Apro hỗ trợ các kiểu `TEXT`, `TEXTAREA`, `NUMBER`, `DATE`, `CHECKBOX` và `SELECT`. Bố cục bản in được xem trước trên FE. Backend giữ trường nghiệp vụ, phiên bản mẫu và dữ liệu từng vòng gửi.
