'use client';
import { useState } from 'react';
import { Modal } from '@/components/shared';

export type FormInfo = { name: string; code: string; description: string };
type Props = {
  initialValue: FormInfo;
  disableCode: boolean;
  onClose: () => void;
  onSave: (value: FormInfo) => void;
};

export function FormInfoDialog({ initialValue, disableCode, onClose, onSave }: Props) {
  const [value, setValue] = useState(initialValue);
  return (
    <Modal title="Thông tin biểu mẫu" onClose={onClose}>
      <form
        className="studio-form-info"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(value);
        }}
      >
        <label className="field-label">
          Tên biểu mẫu
          <input
            id="studio-form-name"
            value={value.name}
            maxLength={150}
            onChange={(e) => setValue({ ...value, name: e.target.value })}
          />
        </label>
        <label className="field-label">
          Mã biểu mẫu
          <input
            id="studio-form-code"
            value={value.code}
            disabled={disableCode}
            maxLength={30}
            onChange={(e) => setValue({ ...value, code: e.target.value.toUpperCase() })}
          />
        </label>
        <label className="field-label">
          Mô tả biểu mẫu
          <textarea
            id="studio-form-description"
            rows={4}
            value={value.description}
            maxLength={500}
            onChange={(e) => setValue({ ...value, description: e.target.value })}
            placeholder="Biểu mẫu này dùng để làm gì?"
          />
        </label>
        <div className="modal-actions">
          <button type="button" className="button" onClick={onClose}>
            Hủy
          </button>
          <button type="submit" className="button primary">
            Áp dụng
          </button>
        </div>
      </form>
    </Modal>
  );
}
