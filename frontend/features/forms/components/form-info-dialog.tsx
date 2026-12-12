'use client';
import { useState } from 'react';
import { Modal } from '@/components/shared';

export type FormInfo = { name: string; code: string; description: string; targetUnit?: string };
type Props = {
  initialValue: FormInfo;
  disableCode: boolean; units:{id:string;name:string}[]; disableUnit:boolean;
  onClose: () => void;
  onSave: (value: FormInfo) => void;
};

export function FormInfoDialog({ initialValue, disableCode, units, disableUnit, onClose, onSave }: Props) {
  const [value, setValue] = useState(initialValue);
  return (
    <Modal title="Thông tin biểu mẫu" onClose={onClose}>
      <form
        className="studio-form-info"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({...value,name:value.name.trim()});
        }}
      >
        <label className="field-label">
          Tên biểu mẫu
          <input
            id="studio-form-name"
            value={value.name}
            required pattern=".*\S.*" title="Nhập tên biểu mẫu" maxLength={120}
            onChange={(e) => setValue({ ...value, name: e.target.value })}
          />
        </label>
        <label className="field-label">
          Mã biểu mẫu
          <small>Bắt đầu bằng chữ in hoa, chỉ dùng A–Z, 0–9 và dấu gạch dưới.</small>
          <input
            id="studio-form-code"
            value={value.code}
            disabled={disableCode}
            required maxLength={64} pattern="[A-Z][A-Z0-9_]*" title="Bắt đầu bằng chữ in hoa, chỉ dùng A–Z, 0–9 và dấu gạch dưới"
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
        <label className="field-label">Đơn vị áp dụng
          <select disabled={disableUnit} value={value.targetUnit ?? ''} onChange={e=>setValue({...value,targetUnit:e.target.value})}>
            <option value="">Theo phân công hiện tại</option>
            {units.map(unit=><option key={unit.id} value={unit.id}>{unit.name}</option>)}
          </select>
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
