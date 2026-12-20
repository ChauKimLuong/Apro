# Kiểm thử F-04 đến F-14 của Apro

Chạy trong thư mục backend, với Node.js 24, PostgreSQL cục bộ, Chrome, các gói npm của backend và frontend cùng Prisma Client đã sinh. Chạy `npm run build` sau khi thay đổi backend vì công cụ nạp dữ liệu CiooD dùng dist. Jest kiểm tra trực tiếp mã TypeScript trong src.

```sh
npm run test:qa:report
npm run test:qa:coverage
npm run test:f04:report
npm run test:f14:coverage
```

Có thể thay f04 bằng từng nhóm f05 đến f14. Mỗi lệnh chạy độc lập. Hai lệnh qa chạy 183 mã trong cases.json một lần mỗi mã. Sáu ca US-40 thuộc cả F-08, F-09 và F-10 nên không cộng số ca trong các trang riêng để suy ra tổng.

## Dữ liệu và môi trường

- Bộ chạy chỉ nhận cấu hình nguồn cục bộ 127.0.0.1 cổng 5434, tên apro và schema public trong .env. Cần quyền tạo DB. Kết nối quản trị dùng postgres, tạo DB mới tên ngẫu nhiên apro_ciood_qa_*, triển khai migrations và nạp 20 tài khoản, 12 biểu mẫu. Bộ chạy kiểm tra tên trước khi dùng và xóa DB do chính lượt chạy tạo trong finally.
- Chrome dùng bản sao Next.js tạm và cookie của người dùng thử nghiệm. Có thể chỉ định APRO_E2E_CHROME. Không dùng tài khoản thật. Trên Windows, tar.exe tạo ZIP bên cạnh thư mục kết quả.
- TC-US-14-05 và TC-US-18-05 thử nháp không hợp lệ chèn trong DB QA sau khi API chặn lưu. US-28 dùng trigger gây lỗi khi ghi dữ liệu để kiểm tra rollback. US-30 và US-31 dùng đồng hồ mô phỏng. US-32 dùng giờ liên tục cho ca qua nửa đêm. TC-US-32-06 và TC-US-33-01 dùng lịch quét thật, đặt hai mốc gần thời điểm chạy và đo độ trễ từ mốc đó. US-38 dùng dữ liệu thời gian thiết lập riêng để kiểm tra phép tổng hợp.
- Các ca E2E/UI kết hợp API và Chrome. Hai lần ghi cùng phiên bản nháp dùng hai yêu cầu HTTP, sau đó Chrome kiểm tra kết quả. Chuyển phân công dùng khóa phiên của giao diện. Bộ này không đo hiệu năng k6 hoặc kết quả CI.

## Minh chứng

Mở reports/qa/<lượt>/report.html, results.json hoặc trang từng nhóm. execution.json ghi trạng thái Jest, observations.json ghi yêu cầu HTTP, mã phản hồi và quan sát. Ảnh, CSV và bản in PDF dùng tiền tố mã ca. Thư mục coverage có HTML, JSON và LCOV cho authorization, form-templates, workflows, workflow-execution và requests trong toàn lượt chạy. Không cộng tỷ lệ các báo cáo riêng.

Pass nghĩa là các kiểm tra đã đạt. Fail chỉ ra sai khác cần đối chiếu. Blocked cho biết thiếu tiền điều kiện. Jest trả mã thoát khác 0 với cả Fail lẫn Blocked. Không dùng số Jest failed thay cho số ca sai nghiệp vụ. Trước khi ghi vào sổ lỗi, cần loại lỗi môi trường và lỗi kịch bản bằng cách xem ảnh, mã HTTP và dữ liệu của ca.
