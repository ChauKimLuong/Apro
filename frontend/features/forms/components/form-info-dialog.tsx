'use client';
import { useRef, useState } from 'react';
import { Modal } from '@/components/shared';

export type FormInfo = { name: string; code: string; description: string; targetUnit?: string };
type Props = {
  initialValue: FormInfo;
  disableCode: boolean; units:{id:string;name:string}[]; disableUnit:boolean;
  onClose: () => void;
  onSave: (value: FormInfo) => void;
};

export function formatFormTitle(input: HTMLInputElement, composing: boolean) {
    const raw = input.value;
    const start = input.selectionStart ?? raw.length;
    const end = input.selectionEnd ?? start;
    const upper = (s: string) => s.normalize('NFC').toLocaleUpperCase('vi');
    const name = composing ? raw : upper(raw);
    if (name !== raw) {
      input.value = name;
      input.setSelectionRange(upper(raw.slice(0, start)).length, upper(raw.slice(0, end)).length);
    }
    return name;
}

export function FormInfoDialog({ initialValue, disableCode, units, disableUnit, onClose, onSave }: Props) {
  const [value, setValue] = useState(initialValue);
  const composing = useRef(false);
  function updateTitle(input: HTMLInputElement) {
    const name = formatFormTitle(input, composing.current);
    setValue(previous => ({ ...previous, name }));
  }
  return (
    <Modal title="Thông tin biểu mẫu" onClose={onClose}>
      <form
        className="studio-form-info"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({...value,name:value.name.trim().normalize('NFC').toLocaleUpperCase('vi')});
        }}
      >
        <label className="field-label">
          Tên biểu mẫu
          <input
            id="studio-form-name"
            value={value.name}
            required pattern=".*\S.*" title="Nhập tên biểu mẫu" maxLength={120}
            onCompositionStart={() => { composing.current = true; }}
            onCompositionEnd={e => { composing.current = false; updateTitle(e.currentTarget); }}
            onChange={e => updateTitle(e.currentTarget)}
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
        <details>
          <summary>Nâng cao · Mã tự sinh</summary>
          <label className="field-label">
            Mã biểu mẫu
          <small>Bắt đầu bằng chữ in hoa, chỉ dùng A–Z, 0–9 và dấu gạch dưới.</small>
          <input
            id="studio-form-code"
            value={value.code}
            disabled={disableCode}
            onInvalid={e => e.currentTarget.closest('details')?.setAttribute('open','')} required maxLength={64} pattern="[A-Z][A-Z0-9_]*" title="Bắt đầu bằng chữ in hoa, chỉ dùng A–Z, 0–9 và dấu gạch dưới"
            onChange={(e) => setValue({ ...value, code: e.target.value.toUpperCase() })}
          />
        </label>
        </details>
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
