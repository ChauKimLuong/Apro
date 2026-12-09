import type { FormFieldType, FormTemplateTargetUnit, TemplatePreset } from './api';

export function formTargetUnitLabel(unit: FormTemplateTargetUnit) {
  return unit.type === 'COMPANY'
    ? `Toàn ${unit.name}`
    : `${unit.name} và các đơn vị trực thuộc`;
}

export const fieldDisplay: Record<
  FormFieldType,
  { name: string; mark: string; placeholder: string }
> = {
  TEXT: { name: 'Văn bản ngắn', mark: 'Aa', placeholder: 'Nhập văn bản' },
  TEXTAREA: { name: 'Văn bản dài', mark: '≡', placeholder: 'Nhập nội dung' },
  NUMBER: { name: 'Số', mark: '123', placeholder: '0' },
  DATE: { name: 'Ngày tháng', mark: '15', placeholder: 'dd/mm/yyyy' },
  SELECT: {
    name: 'Danh sách chọn',
    mark: '▤',
    placeholder: 'Chọn một giá trị',
  },
  CHECKBOX: { name: 'Ô xác nhận', mark: '☑', placeholder: '□ Xác nhận' },
};

export const fieldTypeOptions = (
  Object.keys(fieldDisplay) as FormFieldType[]
).map((type) => ({ id: type, name: fieldDisplay[type].name }));

export const blankTemplate: TemplatePreset = {
  code: 'FORM',
  name: '',
  description: 'Tự chọn các thành phần cần dùng.',
  fields: [],
};
