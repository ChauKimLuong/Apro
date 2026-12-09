import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Hướng dẫn sử dụng · Apro' };

const guides = [
  ['Chọn phân công làm việc', 'Mở menu tài khoản ở góc trên và chọn phân công. Phạm vi và quyền của từng phân công có thể khác nhau.', '/profile', 'Xem hồ sơ'],
  ['Tạo và gửi đơn', 'Chọn mẫu đang sử dụng, điền các trường bắt buộc rồi gửi. Bạn có thể lưu nháp để làm tiếp.', '/requests/new', 'Mở form tạo đơn'],
  ['Duyệt hoặc từ chối', 'Nếu được giao nhiệm vụ, mở Hộp duyệt để xem nội dung và xử lý. Người nộp theo dõi kết quả trong đơn đã gửi.', '/inbox', 'Mở hộp duyệt'],
  ['Tạo mẫu biểu', 'Lưu mẫu nháp, thêm các trường cần điền rồi gửi kiểm duyệt hoặc xuất bản nếu có quyền trong phạm vi áp dụng.', '/forms', 'Mở thư viện mẫu'],
  ['Cấu hình quy trình', 'Chọn phiên bản mẫu, thêm các bước duyệt, cấu hình điều kiện và kích hoạt khi hoàn tất.', '/workflows', 'Mở quy trình'],
  ['Theo dõi thông báo', 'Mở thông báo để đi đến đơn hoặc nhiệm vụ liên quan. Trạng thái đã đọc được lưu theo phân công.', '/notifications', 'Mở thông báo'],
] as const;

export default function HelpPage() {
  return (
    <section className="directory-page" aria-label="Hướng dẫn sử dụng Apro">
      <h1>Hướng dẫn sử dụng Apro</h1>
      <div className="apro-help-grid">
        {guides.map(([title, detail, path, label]) => (
          <article key={path} className="panel">
            <h2>{title}</h2>
            <p>{detail}</p>
            <Link href={path} className="button">{label}</Link>
          </article>
        ))}
      </div>
    </section>
  );
}
