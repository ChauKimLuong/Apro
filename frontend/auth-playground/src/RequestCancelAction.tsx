import { useId, useState } from 'react';

export function RequestCancelAction({
  isDraft,
  busy,
  onConfirm,
}: {
  isDraft?: boolean;
  busy: boolean;
  onConfirm: () => Promise<void>;
}) {
  const confirmationId = useId();
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="employee-status-actions">
      <button
        type="button"
        className="secondary status-lock-action"
        disabled={busy}
        aria-expanded={confirming}
        aria-controls={confirmationId}
        onClick={() => setConfirming(!confirming)}
      >
        Hủy đơn
      </button>
      <section id={confirmationId} className="employee-status-confirm" aria-label="Xác nhận hủy đơn" hidden={!confirming}>
        <p>{isDraft
          ? 'Hủy đơn nháp này? Đơn sẽ biến mất khỏi danh sách Đơn nháp.'
          : 'Hủy đơn đang chờ duyệt? Đơn sẽ chuyển sang Đã hủy trong danh sách Đơn đã gửi.'}</p>
        <div className="employee-status-confirm-buttons">
          <button type="button" className="secondary" disabled={busy} onClick={() => setConfirming(false)}>Quay lại</button>
          <button type="button" className="secondary status-lock-action" disabled={busy} onClick={() => {
            setConfirming(false);
            void onConfirm();
          }}>Xác nhận hủy đơn</button>
        </div>
      </section>
    </div>
  );
}
