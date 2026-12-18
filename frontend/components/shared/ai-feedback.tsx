'use client';
import { useState } from 'react';
import { TbThumbDown, TbThumbUp } from 'react-icons/tb';
import { api } from '@/lib/api/client';

export const recordFeedback = (feature: string, action: string) =>
  api('profile/feedback', 'POST', { feature, action });

export function Feedback({ feature }: { feature: string }) {
  const [state, set] = useState('');
  if (state) {
    return (
      <div className="ai-feedback-bar">
        <small role="status">{state}</small>
      </div>
    );
  }
  return (
    <div className="ai-feedback-bar">
      <span>Gợi ý này có hữu ích?</span>
      <div className="ai-feedback-actions">
        {(['Có', 'Không'] as const).map((v, i) => (
          <button
            className="button small-button"
            type="button"
            key={v}
            onClick={async () => {
              set('Đang lưu…');
              try {
                await recordFeedback(feature, i ? 'negative' : 'positive');
                set('Cảm ơn bạn đã đánh giá.');
              } catch {
                set('Không lưu được đánh giá.');
              }
            }}
          >
            {i === 0 ? <TbThumbUp size={14} aria-hidden="true" /> : <TbThumbDown size={14} aria-hidden="true" />}
            {v}
          </button>
        ))}
      </div>
    </div>
  );
}
