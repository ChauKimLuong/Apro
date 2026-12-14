'use client';

import { type ReactNode, useEffect, useState } from 'react';
import {
  TbAlertTriangle,
  TbArrowBackUp,
  TbBan,
  TbCircleCheck,
  TbDownload,
  TbInfoCircle,
  TbRefresh,
  TbSend,
  TbShieldCheck,
  TbTrash,
  TbX,
} from 'react-icons/tb';
import './toast.css';

export type ToastTone = 'success' | 'danger' | 'warning' | 'info';

export interface ToastProps {
  children: ReactNode;
  onClose: () => void;
  tone?: ToastTone;
  icon?: ReactNode;
  action?: ReactNode;
  duration?: number;
  closeLabel?: string;
  as?: 'div' | 'aside';
  ariaLabel?: string;
  dataNotificationId?: string;
  className?: string;
}

export function resolveToastAppearance(message: string): { tone: ToastTone; icon: ReactNode } {
  const text = message.toLowerCase();
  if (text.includes('thu hồi')) {
    return { tone: 'danger', icon: <TbArrowBackUp size={22} /> };
  }
  if (text.includes('xóa') || text.includes('gỡ')) {
    return { tone: 'danger', icon: <TbTrash size={22} /> };
  }
  if (
    text.includes('hủy') ||
    text.includes('từ chối') ||
    text.includes('kết thúc') ||
    text.includes('ngừng') ||
    text.includes('khóa')
  ) {
    return { tone: 'danger', icon: <TbBan size={22} /> };
  }
  if (text.includes('cảnh báo') || text.includes('không thể') || text.includes('thất bại')) {
    return { tone: 'warning', icon: <TbAlertTriangle size={22} /> };
  }
  if (text.includes('chuyển') || text.includes('thay thế') || text.includes('thử lại')) {
    return { tone: 'info', icon: <TbRefresh size={22} /> };
  }
  if (text.includes('cập nhật') || text.includes('kiểm tra')) {
    return { tone: 'info', icon: <TbInfoCircle size={22} /> };
  }
  if (text.includes('xuất')) {
    return { tone: 'success', icon: <TbDownload size={22} /> };
  }
  if (text.includes('đổi mật khẩu')) {
    return { tone: 'success', icon: <TbShieldCheck size={22} /> };
  }
  if (text.includes('gửi')) {
    return { tone: 'success', icon: <TbSend size={22} /> };
  }
  return { tone: 'success', icon: <TbCircleCheck size={23} /> };
}

export function Toast({
  children,
  onClose,
  tone = 'success',
  icon,
  action,
  duration = 4000,
  closeLabel = 'Đóng thông báo',
  as: Tag = 'div',
  ariaLabel,
  dataNotificationId,
  className,
}: ToastProps) {
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!duration || duration <= 0) return;
    const fadeDelay = Math.max(0, duration - 200);
    const fade = setTimeout(() => setLeaving(true), fadeDelay);
    const dismiss = setTimeout(onClose, duration);
    return () => {
      clearTimeout(fade);
      clearTimeout(dismiss);
    };
  }, [duration, onClose]);

  const defaultIcon =
    tone === 'danger' ? (
      <TbBan size={22} />
    ) : tone === 'warning' ? (
      <TbAlertTriangle size={22} />
    ) : tone === 'info' ? (
      <TbInfoCircle size={22} />
    ) : (
      <TbCircleCheck size={23} />
    );

  const classes = [
    'app-toast',
    `app-toast--${tone}`,
    'no-print',
    leaving ? 'is-leaving' : '',
    className || '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <Tag className={classes} aria-label={ariaLabel} data-notification-id={dataNotificationId}>
      <span className="app-toast-icon" aria-hidden="true">
        {icon ?? defaultIcon}
      </span>
      <p className="app-toast-body" role="status" aria-atomic="true">
        {children}
      </p>
      {action}
      <button type="button" className="app-toast-close" aria-label={closeLabel} onClick={onClose}>
        <TbX size={18} />
      </button>
    </Tag>
  );
}
