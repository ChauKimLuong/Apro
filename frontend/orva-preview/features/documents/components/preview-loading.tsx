import { Modal } from '@/components/shared';

export function PreviewLoading({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <Modal title={title} onClose={onClose}>
      <p className="modal-description" role="status">Đang mở tài liệu…</p>
    </Modal>
  );
}
