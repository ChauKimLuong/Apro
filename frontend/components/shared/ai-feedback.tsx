'use client';
import { useState } from 'react';
import { api } from '@/lib/api/client';
export const recordFeedback = (feature: string, action: string) =>
  api('profile/feedback', 'POST', { feature, action });
export function Feedback({ feature }: { feature: string }) {
  const [state, set] = useState('');
  if (state) return <small role="status">{state}</small>;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      Gợi ý này có hữu ích?
      {['Có', 'Không'].map((v, i) => (
        <button
          className="button small-button"
          type="button"
          key={v}
          onClick={async () => {
            set('Đang lưu…');
            try {
              await recordFeedback(feature, i ? 'negative' : 'positive');
              set('Đã ghi nhận đánh giá.');
            } catch {
              set('Không lưu được đánh giá.');
            }
          }}
        >
          {v}
        </button>
      ))}
    </div>
  );
}
