import Image from 'next/image';

const previews = [
  { src: '/help/configure-workflow.png', title: 'Thiết kế quy trình trong Demo',
    detail: 'Apro có API chỉnh bước và kích hoạt. Mô phỏng và khôi phục phiên bản là các chức năng riêng của Demo.' },
  { src: '/help/print-workspace.png', title: 'Không gian in hồ sơ',
    detail: 'Ảnh tham chiếu từ Demo. Cấu hình mẫu in, tệp đính kèm và cộng tác chưa được nối vào API Apro.' },
];

export default function Page() {
  return (
    <section className="directory-page">
      <h1>Giao diện tham chiếu</h1>
      <p>Ủy quyền, chuyển giao và báo cáo điểm chậm thuộc bộ tính năng Demo. Các ảnh bên dưới dùng để đối chiếu giao diện khi tích hợp.</p>
      {previews.map(({ src, title, detail }) => (
        <figure key={src} style={{ margin: '20px 0 28px' }}>
          <figcaption><strong>{title}</strong><p>{detail}</p></figcaption>
          <Image src={src} alt={title} width={1280} height={720} style={{ width: 'min(100%, 1100px)', height: 'auto', borderRadius: 12 }} />
        </figure>
      ))}
    </section>
  );
}
