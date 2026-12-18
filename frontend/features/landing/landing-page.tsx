'use client';

import Image from 'next/image';
import { useState } from 'react';
import { TbArrowUp, TbFilePencil, TbSend, TbChecklist, TbCircleCheck } from 'react-icons/tb';
import './landing.css';

const steps = [
  [TbFilePencil, 'Tạo đơn', 'Chọn mẫu phù hợp và điền thông tin.'],
  [TbSend, 'Gửi yêu cầu', 'Apro chuyển đơn đến người duyệt theo quy trình.'],
  [TbChecklist, 'Phê duyệt', 'Người duyệt xem xét và có thể yêu cầu bổ sung.'],
  [TbCircleCheck, 'Hoàn tất', 'Nhận kết quả và xem lại lịch sử xử lý.'],
] as const;

const features = [
  ['workflow', 'Quy trình', 'Xác định từng bước duyệt, người phụ trách và điều kiện chuyển bước.'],
  ['forms', 'Biểu mẫu', 'Thêm trường nhập liệu, thiết lập thuộc tính và xem trước bản in A4.'],
  ['requests', 'Yêu cầu', 'Tìm đơn theo tên và lọc theo trạng thái để theo dõi tiến độ.'],
  ['delegation', 'Ủy quyền', 'Chọn người duyệt thay và đặt thời gian bắt đầu, kết thúc ủy quyền.'],
  ['sla', 'Báo cáo', 'Xem số nhiệm vụ quá hạn và tìm những bước đang làm chậm quy trình.'],
];

const questions = [
  [
    'Làm sao để có tài khoản?',
    'Liên hệ quản trị viên của đơn vị để được cấp tài khoản và phân quyền theo công việc.',
  ],
  [
    'Tôi quên mật khẩu thì làm thế nào?',
    <span key="reset">
      Mở <a href="/forgot-password">Quên mật khẩu</a> và nhập email công việc để nhận mã đặt lại mật
      khẩu.
    </span>,
  ],
  [
    'Tôi có thể xem hướng dẫn ở đâu?',
    'Sau khi đăng nhập, mở mục Trợ giúp để xem hướng dẫn tạo đơn, theo dõi và phê duyệt yêu cầu.',
  ],
] as const;

export default function LandingPage() {
  const [active, setActive] = useState(0);
  const [image, label, text] = features[active];
  return (
    <div className="apro-tour">
      <section id="quy-trinh" tabIndex={-1}>
        <h2>Từ lúc gửi đơn đến khi có kết quả</h2>
        <ol>
          {steps.map(([Icon, title, detail]) => (
            <li key={title}>
              <Icon size={32} aria-hidden="true" />
              <h3>{title}</h3>
              <p>{detail}</p>
            </li>
          ))}
        </ol>
      </section>
      <section id="tinh-nang" aria-labelledby="tour-title" tabIndex={-1}>
        <h2 id="tour-title">Khám phá Apro</h2>
        <div role="tablist" aria-label="Tính năng">
          {features.map(([id, title], index) => (
            <button
              key={id}
              id={id}
              role="tab"
              aria-selected={index === active}
              tabIndex={index === active ? 0 : -1}
              aria-controls="preview"
              onClick={() => setActive(index)}
              onKeyDown={(event) => {
                const count = features.length;
                const keys: Record<string, number> = {
                  ArrowLeft: (index + count - 1) % count,
                  ArrowRight: (index + 1) % count,
                  Home: 0,
                  End: count - 1,
                };
                const next = keys[event.key];
                if (next === undefined) return;
                event.preventDefault();
                setActive(next);
                document.getElementById(features[next][0])?.focus();
              }}
            >
              {title}
            </button>
          ))}
        </div>
        <div id="preview" role="tabpanel" tabIndex={0} aria-labelledby={image}>
          <p>{text}</p>
          <Image
            key={image}
            src={'/apro-demo/' + image + '.webp'}
            alt={'Giao diện ' + label + ' của Apro'}
            width={800}
            height={490}
            unoptimized
          />
        </div>
      </section>
      <section id="ho-tro" tabIndex={-1}>
        <h2>Hỗ trợ sử dụng</h2>
        {questions.map(([question, answer]) => (
          <details key={question}>
            <summary>{question}</summary>
            <p>{answer}</p>
          </details>
        ))}
      </section>
      <footer className="apro-tour-footer">
        <div className="apro-tour-footer-inner">
          <div className="apro-tour-footer-brand">
            <strong>© Apro</strong>
            <p>Hệ thống phê duyệt nội bộ</p>
          </div>
          <nav aria-label="Điều hướng phần hướng dẫn">
            <a href="#quy-trinh">Quy trình</a>
            <a href="#tinh-nang">Tính năng</a>
            <a href="#ho-tro">Hỗ trợ</a>
          </nav>
          <a className="apro-tour-login-link" href="#auth-title">
            Về đăng nhập <TbArrowUp size={17} aria-hidden="true" />
          </a>
        </div>
      </footer>
    </div>
  );
}
