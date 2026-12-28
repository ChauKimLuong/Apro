# Kiểm thử F-04 đến F-14 của Apro

Chạy trong thư mục backend, với Node.js 24, PostgreSQL cục bộ, Chrome, các gói npm của backend và frontend cùng Prisma Client đã sinh. Chạy `npm run build` sau khi thay đổi backend vì công cụ nạp dữ liệu CiooD dùng dist. Jest kiểm tra trực tiếp mã TypeScript trong src.

```sh
npm run test:qa:report
npm run test:qa:coverage
npm run test:f04:report
npm run test:f14:coverage
```

Có thể thay f04 bằng từng nhóm f05 đến f14. Mỗi lệnh chạy độc lập. Hai lệnh qa chạy 186 mã trong cases.json một lần mỗi mã. Sáu ca US-40 thuộc cả F-08, F-09 và F-10 nên không cộng số ca trong các trang riêng để suy ra tổng.

## Dữ liệu và môi trường

- Bộ chạy đọc `APRO_QA_DATABASE_URL` từ môi trường hoặc `DATABASE_URL` trong `.env` nếu chưa đặt biến riêng. Chỉ dùng PostgreSQL cục bộ tại `127.0.0.1` cổng `5434`, tên `apro` và schema `public`. Bộ chạy đặt `GEMINI_API_KEY` thành chuỗi rỗng để tránh dùng hạn mức AI thật. Cần quyền tạo DB. Kết nối quản trị dùng postgres, tạo DB mới tên ngẫu nhiên apro_ciood_qa_*, triển khai migrations và nạp 20 tài khoản, 12 biểu mẫu. Bộ chạy kiểm tra tên trước khi dùng và xóa DB do chính lượt chạy tạo trong finally.
- Chrome dùng bản sao Next.js tạm và cookie của người dùng thử nghiệm. Có thể chỉ định APRO_E2E_CHROME. Không dùng tài khoản thật. Trên Windows, tar.exe tạo ZIP bên cạnh thư mục kết quả.
- TC-US-14-05 và TC-US-18-05 thử nháp không hợp lệ chèn trong DB QA sau khi API chặn lưu. US-28 dùng trigger gây lỗi khi ghi dữ liệu để kiểm tra rollback. US-30 và US-31 dùng đồng hồ mô phỏng. US-32 dùng giờ liên tục cho ca qua nửa đêm. TC-US-32-06 và TC-US-33-01 dùng lịch quét thật, đặt hai mốc gần thời điểm chạy và đo độ trễ từ mốc đó. US-38 dùng dữ liệu thời gian thiết lập riêng để kiểm tra phép tổng hợp.
- Các ca E2E/UI kết hợp API và Chrome. Hai lần ghi cùng phiên bản nháp dùng hai yêu cầu HTTP, sau đó Chrome kiểm tra kết quả. Chuyển phân công dùng khóa phiên của giao diện. Bộ này không đo hiệu năng k6 hoặc kết quả CI.

## Kiểm thử bổ sung trên môi trường QA

Các lệnh sau chạy từ thư mục backend. Dùng PostgreSQL QA cục bộ với quyền tạo cơ sở dữ liệu tạm. Mỗi lệnh ghi kết quả riêng trong reports/qa. Các lượt đo không bổ sung mã ca vào danh mục hồi quy CI.

| Lệnh | Phạm vi và kết quả |
| --- | --- |
| `npm run test:kpi02` | 27 ca F-09 và một phép đo Playwright gồm 10 lượt tạo, gửi hồ sơ mua sắm. Đọc kpi02.json sau khi Jest thành công. Thời gian trung bình của thao tác tự động phải ≤ 300.000 ms. |
| `npm run test:kpi04` | 32 ca US-24 đến US-28 và US-36. Xem kpi04.json để đối chiếu hồ sơ, nhiệm vụ, vòng gửi, người thực hiện, quyết định và thời điểm cho 36 quyết định. |
| `npm run test:performance` | NFR-01 đến NFR-03, xem [hướng dẫn k6](../performance/README.md). |
| `npm run test:integrity` | NFR-05, xem [kiểm thử giao dịch](INTEGRITY.md). |
| `npm run test:sla` | NFR-06, xem [đo độ trễ thông báo](SLA.md). |

NFR-04 cần báo cáo phân quyền và bước rà soát cảnh báo. Làm theo [quy trình kiểm tra bảo mật](../security/README.md).

## Minh chứng

Mở reports/qa/<lượt>/report.html, results.json hoặc trang từng nhóm. execution.json ghi trạng thái Jest, observations.json ghi yêu cầu HTTP, mã phản hồi và quan sát. Ảnh, CSV và bản in PDF dùng tiền tố mã ca. Thư mục coverage có HTML, JSON và LCOV cho authorization, form-templates, workflows, workflow-execution và requests trong toàn lượt chạy. Không cộng tỷ lệ các báo cáo riêng.

Pass nghĩa là các kiểm tra đã đạt. Fail chỉ ra sai khác cần đối chiếu. Blocked cho biết thiếu tiền điều kiện. Jest trả mã thoát khác 0 với cả Fail lẫn Blocked. Không dùng số Jest failed thay cho số ca sai nghiệp vụ. Trước khi ghi vào sổ lỗi, cần loại lỗi môi trường và lỗi kịch bản bằng cách xem ảnh, mã HTTP và dữ liệu của ca.
