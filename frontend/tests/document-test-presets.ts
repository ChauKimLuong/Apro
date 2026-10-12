import type { Field } from '@/features/forms/types';
import { defaultTableColumns, resolvePrintConfig, type PrintConfig } from '../features/documents/types';

function field(
  key: string,
  label: string,
  type = 'TEXT',
  full_width = false,
  required = true,
): Field {
  return { key, label, type, full_width, is_required: required, options: [] };
}

export function leaveFields(): Field[] {
  return [
    field('employeeCode', 'Mã nhân viên (MSNV)'),
    {
      ...field('leaveType', 'Loại nghỉ phép', 'SELECT'),
      options: ['Nghỉ phép năm', 'Nghỉ việc riêng', 'Nghỉ không hưởng lương'],
    },
    field('startDate', 'Từ ngày', 'DATE'),
    { ...field('startPeriod', 'Bắt đầu từ buổi', 'SELECT'), options: ['Sáng', 'Chiều'] },
    field('endDate', 'Đến hết ngày', 'DATE'),
    { ...field('endPeriod', 'Kết thúc sau buổi', 'SELECT'), options: ['Sáng', 'Chiều'] },
    field('leaveBalanceBefore', 'Phép còn lại trước nghỉ (ngày)', 'NUMBER', false, false),
    field('leaveDays', 'Số ngày xin nghỉ', 'NUMBER'),
    field('leaveBalanceAfter', 'Phép dự kiến sau nghỉ (ngày)', 'NUMBER', false, false),
    field('contactPhone', 'Điện thoại liên hệ trong thời gian nghỉ'),
    field('reason', 'Lý do xin nghỉ', 'TEXTAREA', true),
    field('handover', 'Người tiếp nhận và nội dung bàn giao', 'TEXTAREA', true),
  ];
}

export function purchaseFields(): Field[] {
  return [
    field('employeeCode', 'Mã nhân viên (MSNV)'),
    field('requiredDate', 'Thời hạn cần hàng', 'DATE'),
    field('purpose', 'Mục đích / Sự cần thiết', 'TEXTAREA', true),
    field('supplier', 'Nhà cung cấp dự kiến', 'TEXT', false, false),
    {
      ...field('vatBasis', 'Thuế GTGT trong dự toán', 'SELECT'),
      options: ['Chưa bao gồm VAT', 'Đã bao gồm VAT', 'Không áp dụng VAT'],
    },
    field('deliveryAddress', 'Địa điểm nhận hàng'),
    field('receiver', 'Người phụ trách nhận / Liên hệ'),
    {
      ...field('items', 'Danh mục hàng hóa đề nghị', 'TABLE', true),
      columns: [
        { key: 'description', label: 'Tên hàng / Quy cách', type: 'TEXT' },
        { key: 'unit', label: 'ĐVT', type: 'TEXT', width: 15 },
        { key: 'quantity', label: 'Số lượng', type: 'NUMBER', width: 18 },
        { key: 'unitPrice', label: 'Đơn giá dự kiến (VND)', type: 'NUMBER', width: 32 },
        { key: 'amount', label: 'Thành tiền dự kiến (VND)', type: 'NUMBER', width: 36 },
      ],
    },
    field('amount', 'Tổng kinh phí đề nghị (VND)', 'NUMBER', false),
    field('budgetSource', 'Nguồn kinh phí'),
    field('attachmentsNote', 'Hồ sơ / Tài liệu kèm theo (ghi tên tệp)', 'TEXTAREA', true, false),
  ];
}

export function travelFields(): Field[] {
  return [
    field('employeeCode', 'Mã nhân viên (MSNV)'),
    field('travelDays', 'Tổng số ngày công tác', 'NUMBER'),
    field('destination', 'Địa điểm / Đơn vị đến công tác', 'TEXT', true),
    field('startDate', 'Ngày khởi hành', 'DATE'),
    field('endDate', 'Ngày kết thúc', 'DATE'),
    field('purpose', 'Mục đích công tác', 'TEXTAREA', true),
    field('transport', 'Phương tiện di chuyển'),
    field('participants', 'Người cùng đi', 'TEXT', false, false),
    {
      ...field('expenses', 'Dự toán chi phí', 'TABLE', true),
      columns: [
        { key: 'description', label: 'Khoản chi / Nội dung', type: 'TEXT' },
        { key: 'amount', label: 'Dự toán (VND)', type: 'NUMBER', width: 40 },
      ],
    },
    field('amount', 'Tổng kinh phí dự kiến (VND)', 'NUMBER'),
    field('advanceAmount', 'Đề nghị tạm ứng (VND)', 'NUMBER', false, false),
    {
      ...field('paymentMethod', 'Hình thức nhận tạm ứng', 'SELECT', false, false),
      options: ['Không tạm ứng', 'Tiền mặt', 'Chuyển khoản'],
    },
    field('settlementDate', 'Thời hạn đề nghị hoàn ứng', 'DATE', false, false),
    field(
      'bankDetails',
      'Thông tin chuyển khoản (ngân hàng, STK, chủ tài khoản)',
      'TEXTAREA',
      true,
      false,
    ),
  ];
}

export const documentPresets = [
  {
    id: 'leave',
    recipient: 'Ban Giám đốc và Phòng Nhân sự',
    name: 'Đơn xin nghỉ phép',
    fields: leaveFields,
    layout: 'formal',
    decoration: 'none',
    signatures: ['Người làm đơn', 'Quản lý xác nhận', 'Người phê duyệt'],
  },
  {
    id: 'purchase',
    recipient: 'Bộ phận Mua hàng và người có thẩm quyền phê duyệt',
    name: 'Yêu cầu mua hàng',
    fields: purchaseFields,
    layout: 'business',
    decoration: 'band',
    signatures: ['Người đề nghị', 'Kiểm tra ngân sách', 'Người phê duyệt'],
  },
  {
    id: 'travel',
    recipient: 'Ban Giám đốc và bộ phận phụ trách công tác',
    name: 'Đơn xin công tác',
    fields: travelFields,
    layout: 'business',
    decoration: 'frame',
    signatures: ['Người đề nghị', 'Quản lý xác nhận', 'Kế toán / Ngân sách', 'Người phê duyệt'],
  },
  {
    id: 'delivery',
    recipient: '',
    name: 'Phiếu giao nhận hàng hóa',
    fields: deliveryFields,
    layout: 'delivery',
    decoration: 'geometric',
    signatures: ['Người lập phiếu', 'Người giao hàng', 'Người nhận hàng'],
  },
] as const;

export function presetPrintConfig(
  preset: (typeof documentPresets)[number],
  current?: Partial<PrintConfig>,
): PrintConfig {
  return resolvePrintConfig({
    ...current,
    recipient: preset.recipient,
    introduction: '',
    footer: '',
    density: 'compact',
    layout: preset.layout,
    decoration: preset.decoration,
    signatures: [...preset.signatures],
  });
}

export function deliveryFields(): Field[] {
  const field = (key: string, label: string, type = 'TEXT', full_width = false): Field => ({
    key,
    label,
    type,
    full_width,
    is_required: true,
    options: [],
  });
  return [
    field('deliveryTo', 'Giao đến / Người nhận'),
    field('deliveryFrom', 'Đơn vị / Người giao'),
    field('deliveryAddress', 'Địa chỉ giao hàng', 'TEXT', true),
    field('orderNumber', 'Số đơn hàng'),
    field('deliveryDate', 'Ngày giao hàng', 'DATE'),
    {
      ...field('items', 'Chi tiết hàng hóa', 'TABLE', true),
      columns: defaultTableColumns.map((c) => ({ ...c })),
    },
    { ...field('driverNotes', 'Ghi chú giao hàng', 'TEXTAREA'), is_required: false },
    { ...field('warehouseNotes', 'Ghi chú kho', 'TEXTAREA'), is_required: false },
  ];
}
