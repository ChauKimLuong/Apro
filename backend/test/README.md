# Kiểm thử hồi quy Apro

Danh mục gồm 324 mã ca duy nhất. F-01 có 61 ca, F-02 có 52 ca, F-03 có 25 ca và F-04 đến F-14 có 186 ca. Sáu ca US-40 thuộc nhiều nhóm và chỉ được tính một lần. Các bài kiểm tra dữ liệu nền tính riêng.

## Chuẩn bị trên máy phát triển

Dùng Node.js 24, PostgreSQL cục bộ, Mailpit và Chrome. Chạy `npm ci` trong cả frontend và backend. Trong backend, tạo `.env` từ `.env.example` nếu chưa có và điền cấu hình cục bộ. Chạy các lệnh sau trong thư mục backend.

```sh
docker compose up -d
npx prisma generate
npm run build
```

### Hồi quy trên Chrome

Chạy `npm run build` trong frontend và backend, sau đó chạy `npm run test:qa:web` trong backend. Có thể đặt `APRO_E2E_CHROME` trỏ đến tệp thực thi Chrome. Bộ kiểm thử dùng cấu hình kết nối PostgreSQL cục bộ từ `APRO_QA_DATABASE_URL` hoặc `.env`, tại 127.0.0.1 cổng 5434 với tên apro hoặc apro_ciood_chuong5 và schema public. Tài khoản PostgreSQL cần quyền tạo cơ sở dữ liệu. Chương trình tạo cơ sở dữ liệu riêng có tên ngẫu nhiên, khởi động Nest và Next trên các cổng tạm rồi dọn dữ liệu thử khi kết thúc.

Bảy ca WEB-01 đến WEB-07 kiểm tra thu hồi quyền xem nhật ký, lịch sử nháp đã hủy, tra cứu tiếng Việt, nút lưu ở 768 px, mất kết nối, đính kèm sai định dạng và đăng xuất giữa hai tab. Hai ca kiểm tra lỗi 403 khi xuất CSV và mất mạng khi lưu nháp dùng phản hồi mô phỏng của Playwright. Kết quả từng ca nằm trong `reports/qa/<lần chạy>/web-results.json`. Bộ này chạy riêng với danh mục 324 ca.

### F-01

Tạo database trống `apro_ciood_qa_f01` một lần. Tạo tệp cục bộ `.env.test` chỉ có dòng `DATABASE_URL` dùng thông tin PostgreSQL cục bộ giống `.env` nhưng thay tên database bằng `apro_ciood_qa_f01`. Giữ máy chủ `127.0.0.1`, cổng `5434` và `?schema=public`. Không sao chép thông tin Gmail vào tệp kiểm thử.

```sh
node -r ./test/f01-env.cjs node_modules/prisma/build/index.js migrate deploy
npm run seed:f01
npm run test:f01:coverage
```

Lệnh seed tạo tám tài khoản mẫu và lưu bí mật ngẫu nhiên vào `.env.test`. Chạy lại lệnh seed trước mỗi đợt để gia hạn mật khẩu tạm đã hết hạn của tài khoản mẫu. Giữ tệp này cho những lần chạy sau. Jest dùng Mailpit ở cổng 1025 và đọc thư thử qua cổng 8025.

### F-02 đến F-14

Nếu `.env` dùng database demo `apro_ciood_chuong5`, đặt biến môi trường `APRO_QA_DATABASE_URL` trong phiên terminal chạy kiểm thử. Dùng chuỗi kết nối PostgreSQL cục bộ với máy chủ `127.0.0.1`, cổng `5434` và phần cuối `/apro?schema=public`. Các lệnh bên dưới dùng thông tin này để tạo hoặc chọn database QA riêng. Khi biến này không được đặt, các lệnh đọc `DATABASE_URL` từ `.env` và vẫn kiểm tra cùng điều kiện trước khi chạy. Giữ nguyên cấu hình của backend demo.

```sh
npm run db:f02:setup
npm run test:f02:coverage
npm run db:f03:setup
npm run test:f03:coverage
npm run test:qa:coverage
```

Xem [F-02](F02-Test-Data.md), [F-03](F03-Test-Data.md) và [F-04 đến F-14](qa/README.md) để biết chi tiết về quyền tạo database, dữ liệu và cách chạy riêng từng nhóm.

## Kết quả

Mở `report.html` trong thư mục lần chạy dưới `reports/f01`, `reports/f02`, `reports/f03` hoặc `reports/qa`. Dùng `coverage/coverage-final.json` để gộp bộ đếm Istanbul theo tệp. Không cộng hay lấy trung bình tỷ lệ phần trăm của các phạm vi có mã nguồn chung. Không đưa tệp môi trường, trace, báo cáo hoặc dữ liệu trình duyệt vào Git.
