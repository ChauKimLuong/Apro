export type PrintConfig = {
  version: 1;
  layout: 'business' | 'formal' | 'delivery';
  accent: 'navy' | 'terracotta' | 'slate';
  decoration: 'none' | 'band' | 'geometric' | 'frame';
  economy: boolean;
  density: 'standard' | 'compact';
  organization: string;
  contact: string;
  recipient: string;
  introduction: string;
  footer: string;
  signatures: string[];
};

export type DocumentContext = {
  code?: string | null;
  status?: string;
  date?: string | null;
  requester?: string;
  unit?: string;
  position?: string;
  templateVersion?: number;
};

export const defaultPrintConfig: PrintConfig = {
  version: 1,
  layout: 'business',
  accent: 'navy',
  decoration: 'none',
  economy: false,
  density: 'standard',
  organization: '',
  contact: '',
  recipient: '',
  introduction: '',
  footer: '',
  signatures: ['Người lập', 'Người phê duyệt'],
};

export function layoutSignatures(layout: PrintConfig['layout']) {
  return layout === 'delivery'
    ? ['Người lập phiếu', 'Người giao hàng', 'Người nhận hàng']
    : ['Người lập', 'Người phê duyệt'];
}

export const documentLayouts = [
  {
    id: 'business',
    name: 'Hai cột',
    description: 'Thông tin hai cột, nội dung theo nhóm.',
  },
  {
    id: 'formal',
    name: 'Một cột',
    description: 'Nội dung một cột, kính gửi và lời đề nghị.',
  },
  {
    id: 'delivery',
    name: 'Đầu trang nổi bật',
    description: 'Đầu phiếu nổi bật, bảng chi tiết và xác nhận.',
  },
] as const;

export const documentDecorations = [
  { id: 'none', name: 'Không họa tiết' },
  { id: 'band', name: 'Dải màu đầu trang' },
  { id: 'geometric', name: 'Mảng hình học' },
  { id: 'frame', name: 'Viền mảnh' },
] as const;

export function resolvePrintConfig(config?: Partial<PrintConfig> | null): PrintConfig {
  return {
    ...defaultPrintConfig,
    ...config,
    signatures: config?.signatures?.length
      ? config.signatures
      : layoutSignatures(config?.layout ?? 'business'),
  };
}

export const defaultTableColumns = [
  { key: 'itemCode', label: 'Mã hàng', type: 'TEXT', width: 25 },
  { key: 'description', label: 'Tên hàng / Quy cách', type: 'TEXT' },
  { key: 'quantity', label: 'Số lượng', type: 'NUMBER', width: 22 },
  { key: 'unit', label: 'Đơn vị', type: 'TEXT', width: 18 },
] as const;

export function formatDocumentValue(type: string, value: unknown): string {
  if (value === undefined || value === null || value === '') return '';
  if (type === 'CHECKBOX') return value === true ? '☑ Có' : '☐ Không';
  if (type === 'NUMBER' && typeof value === 'number')
    return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 10 }).format(value);
  if (type === 'DATE' && /^\d{4}-\d{2}-\d{2}$/.test(String(value)))
    return String(value).split('-').reverse().join('/');
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}
