# CiooD · Kịch bản trình bày Apro

Mở [Apro](http://localhost:3000/login). Tài khoản minh họa dùng đuôi `@ciood.test`. Xem mật khẩu riêng trong tệp nội bộ trên máy demo. Chỉ trình chiếu cửa sổ Apro. Dùng các hồ sơ Chrome khác nhau cho từng người hoặc đăng xuất trước khi đổi tài khoản. Các tab trong cùng hồ sơ Chrome dùng chung phiên.

## Demo chính trong 5–7 phút

1. **An** (`an`) mở Cơ cấu tổ chức → Sơ đồ tổ chức. Chỉ ra Hà thuộc phòng Kinh doanh, báo cáo cho Dũng. Trong Quy trình phê duyệt, tìm “mua sắm” và mở quy trình đang dùng. Giải thích hai điều kiện loại trừ nhau.
2. **Hà** (`ha`) mở Tạo yêu cầu → Đề nghị mua sắm thiết bị. Điền “Máy in màu”, số lượng 1, lý do “In tài liệu hội thảo”. Đặt số tiền 4.999.999 đồng và nhìn khung Luồng phê duyệt. Dũng xác nhận, sau đó Trâm hoặc Huy duyệt là xong. Đổi sang 5.000.000 đồng ngay trên cùng đơn. Bước Tài chính riêng được bỏ qua. Gửi phê duyệt và xác nhận.
3. **Dũng** (`dung`) mở Hộp phê duyệt, chọn đơn “Máy in màu” của Hà và phê duyệt bước đầu. Có thể trình diễn Trả để bổ sung ở đây, sau đó dùng Hà chỉnh đơn và gửi lại.
4. **Trâm** (`tram`) duyệt ngân sách. Mở Tiến trình duyệt và chỉ ra bước Hội đồng vẫn chờ **Quân** (`quan`). Đây là chế độ ALL. Dùng Quân duyệt kỹ thuật để đi tiếp.
5. **Minh** (`minh`) hoặc **Vân** (`van`) phê duyệt bước cuối. Chỉ cần một người đồng ý ở bước này, chế độ ANY.
6. Quay về **Hà** → Yêu cầu của tôi → Tiến trình duyệt. Mở Lịch sử, Các lần gửi và In / Lưu PDF. Dùng **An** xem Nhật ký hoạt động, Thống kê biểu mẫu và Thời hạn & điểm chậm.

**Nếu ít thời gian**, mở ngay đơn “Máy chiếu di động” 8.500.000 đồng đã qua Dũng và đang chờ Trâm cùng Quân. Kiểm tra tên thiết bị trước khi duyệt vì hai đơn có cùng tên biểu mẫu.

## Ba tình huống dự phòng

- **Nghỉ phép**. Dùng Hà, chọn từ thứ Hai tới thứ Ba, thứ Tư rồi thứ Sáu của một tuần không có ngày lễ. Hai ngày chỉ qua Dũng. Ba ngày thêm Lan hoặc Mai. Năm ngày thêm Minh hoặc Vân. Hệ thống tính ngày làm việc. Có sẵn đơn 5 ngày chờ Dũng.
- **Ủy quyền**. Dũng tạo lịch đang có hiệu lực cho Phúc (`phuc`), sau đó Hà gửi đơn nghỉ một ngày mới. Phúc không có quyền duyệt thường trực. Mở hộp duyệt của Phúc để xử lý thay, sau đó Dũng xem Lịch sử ủy quyền và thu hồi lịch. Làm phần này sau demo chính để tránh chuyển cả nhiệm vụ đang chờ.
- **Bổ sung hồ sơ**. Hà mở Đề nghị thanh toán hóa đơn AD-1026 đã bị trả, thêm tệp PDF, PNG hoặc JPEG dưới 2 MiB và gửi lại. So sánh hai vòng trong Các lần gửi. Dùng chứng từ giả lập.

## Các mẫu khác

| Mẫu | Điều kiện quan trọng |
| --- | --- |
| Làm việc từ xa | Từ 3 ngày làm việc thêm Nhân sự |
| Đi công tác | Nước ngoài **hoặc** từ 10 triệu đồng thêm Ban giám đốc |
| Tạm ứng | Từ 10 triệu đồng thêm Ban giám đốc |
| Thanh toán | Từ 20 triệu đồng thêm Ban giám đốc |
| Làm thêm giờ | Từ 4 giờ thêm Nhân sự |
| Điều chỉnh chấm công | Quản lý rồi Nhân sự |
| Cấp quyền truy cập | Quyền quản trị phải qua Ban giám đốc trước Công nghệ |
| Sửa chữa thiết bị | Bảo hoặc Quân tiếp nhận |
| Đào tạo | Có học phí thêm Tài chính, từ 5 triệu đồng thêm Ban giám đốc |
| Tuyển dụng | Ngoài kế hoạch thêm Tài chính trước Ban giám đốc |

Các ngưỡng trên là chính sách giả lập. Giờ làm việc từ 08 giờ đến 17 giờ, thứ Hai đến thứ Sáu. Đơn đang chờ vẫn tính hạn theo đồng hồ thật, nên có thể hiện quá hạn vào ngày trình bày.

## Tái tạo dữ liệu cho lập trình viên

Trong `backend`, trỏ `DATABASE_URL` vào một database PostgreSQL **trống** trên localhost có tên bắt đầu bằng `apro_ciood_`. Đặt `CIOOD_PRIVATE_DIR` là thư mục riêng ngoài kho Git. Mặc định mỗi tài khoản có mật khẩu riêng. Nếu có tệp `demo-password.txt` trong thư mục này, bộ seed và kiểm thử sẽ dùng mật khẩu chung trong tệp cho bản demo local. Giữ kín thư mục này.

Chạy lần lượt `npx prisma migrate deploy`, `npx prisma generate`, `npm run build` và `npm run seed:ciood`. Chạy `node --env-file=.env prisma/ciood/verify.cjs` để mô phỏng 25 tình huống cho 20 người. Chỉ chạy `node --env-file=.env prisma/ciood/check-flows.cjs` trên bản sao tên `apro_ciood_qa*` vì script này tạo thêm đơn và lịch ủy quyền. Các script dùng cùng thư mục riêng để đăng nhập.

Không chạy bộ seed Công ty A trên database CiooD. Khi cần làm mới, khởi tạo database trống khác và kiểm tra xong trước khi chuyển kết nối.
