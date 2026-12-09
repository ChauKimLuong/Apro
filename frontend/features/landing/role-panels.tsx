'use client';

import { useState } from 'react';
import { publicMediaUrl } from '@/config/public-media';
import { TbFileCheck, TbUserCog, TbUserEdit } from 'react-icons/tb';

const roles = [
  { icon: TbUserEdit, title: 'Nhân viên', text: 'Tạo, gửi, bổ sung và theo dõi yêu cầu.', photo: 'staff' },
  { icon: TbFileCheck, title: 'Người phê duyệt', text: 'Xem hồ sơ, phê duyệt, từ chối hoặc yêu cầu bổ sung.', photo: 'approver' },
  { icon: TbUserCog, title: 'Người quản trị', text: 'Quản lý biểu mẫu, quy trình, nhân sự và quyền truy cập.', photo: 'administrator' },
] as const;

export default function RolePanels() {
  const [active, setActive] = useState<number | null>(null);

  return (
    <div
      className={`lp-role-grid${active !== null ? ' has-active' : ''}`}
      onPointerLeave={() => {
        if (!document.activeElement?.closest('.lp-role-grid')) setActive(null);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setActive(null);
      }}
    >
      {roles.map(({ icon: Icon, title, text, photo }, index) => (
        <button
          key={title}
          type="button"
          className={`lp-role${active === index ? ' is-active' : ''}`}
          aria-expanded={active === index}
          aria-controls={`role-description-${index}`}
          onPointerEnter={(event) => {
            if (event.pointerType === 'mouse') setActive(index);
          }}
          onFocus={() => setActive(index)}
          onClick={() => setActive(index)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setActive(null);
              event.currentTarget.blur();
            }
          }}
        >
          <img className="lp-role-image" src={publicMediaUrl(photo, 1200)} alt="" loading="lazy" />
          <span className="lp-role-icon"><Icon aria-hidden="true" /></span>
          <span className="lp-role-copy">
            <span className="lp-role-title">{title}</span>
            <span className="lp-role-description" id={`role-description-${index}`} hidden={active !== index}>
              {text}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}
