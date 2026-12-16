const field = (key, label, type = 'TEXT', options) => ({
  key,
  label,
  type,
  isRequired: true,
  fullWidth: type === 'TEXTAREA',
  options,
});
const select = (key, label, ...options) => field(key, label, 'SELECT', options);
const date = (key, label) => field(key, label, 'DATE');
const period = [date('tu_ngay', 'Từ ngày'), date('den_ngay', 'Đến ngày')];
const reason = field('ly_do', 'Lý do', 'TEXTAREA');
const budget = field('so_tien', 'Số tiền (VNĐ)', 'NUMBER');
const note = field('noi_dung', 'Nội dung đề nghị', 'TEXTAREA');
const condition = (fieldKey, operator, value) => ({ fieldKey, operator, value });
const amount = (n) => condition('so_tien', 'GTE', n);
const step = (name, who, conditions = [], mode = 'ANY', hours = 8, conditionMode = 'ALL') => ({
  name,
  who,
  conditions,
  mode,
  hours,
  conditionMode,
});
const lead = step('Quản lý trực tiếp xác nhận', ['manager'], [], 'ALL', 4);
const hr = (...c) => step('Nhân sự kiểm tra chính sách', ['lan', 'mai'], c);
const finance = (...c) => step('Tài chính kiểm tra chứng từ', ['tram', 'huy'], c);
const board = (...c) => step('Ban giám đốc phê duyệt', ['minh', 'van'], c, 'ANY', 16);
const it = (...c) => step('Công nghệ xác nhận yêu cầu', ['quan', 'bao'], c);
const forms = [
  [
    'NGHI_PHEP',
    'Đơn xin nghỉ phép',
    'Nghỉ từ 3 ngày làm việc cần Nhân sự xác nhận, từ 5 ngày cần thêm Ban giám đốc.',
    [
      select('loai_nghi', 'Loại nghỉ', 'Phép năm', 'Nghỉ không lương', 'Nghỉ việc riêng'),
      ...period,
      field('ban_giao', 'Người nhận bàn giao'),
      reason,
    ],
    [lead, hr(condition('@leaveDays', 'GTE', 3)), board(condition('@leaveDays', 'GTE', 5))],
  ],
  [
    'MUA_SAM',
    'Đề nghị mua sắm thiết bị',
    'Dưới 5 triệu đồng chuyển Tài chính. Từ 5 triệu cần cả Kỹ thuật và Tài chính thẩm định trước khi trình Ban giám đốc.',
    [field('thiet_bi', 'Tên thiết bị'), field('so_luong', 'Số lượng', 'NUMBER'), budget, reason],
    [
      lead,
      finance(condition('so_tien', 'LT', 5000000)),
      step('Hội đồng thẩm định kỹ thuật và ngân sách', ['council'], [amount(5000000)], 'ALL', 12),
      board(amount(5000000)),
    ],
  ],
  [
    'TU_XA',
    'Đăng ký làm việc từ xa',
    'Nêu rõ thời gian, nơi làm việc và kết quả dự kiến. Từ 3 ngày làm việc cần thêm Nhân sự.',
    [
      ...period,
      field('dia_diem', 'Nơi làm việc'),
      field('ke_hoach', 'Kế hoạch và kết quả dự kiến', 'TEXTAREA'),
    ],
    [lead, hr(condition('@leaveDays', 'GTE', 3))],
  ],
  [
    'CONG_TAC',
    'Đề nghị đi công tác',
    'Công tác nước ngoài hoặc dự toán từ 10 triệu đồng cần Ban giám đốc duyệt.',
    [
      select('pham_vi', 'Phạm vi', 'Trong nước', 'Nước ngoài'),
      field('diem_den', 'Điểm đến'),
      ...period,
      budget,
      field('muc_dich', 'Mục đích chuyến đi', 'TEXTAREA'),
    ],
    [
      lead,
      finance(),
      step(
        'Ban giám đốc duyệt chuyến đi',
        ['minh', 'van'],
        [amount(10000000), condition('pham_vi', 'EQ', 'Nước ngoài')],
        'ANY',
        16,
        'ANY',
      ),
    ],
  ],
  [
    'TAM_UNG',
    'Đề nghị tạm ứng',
    'Đăng ký số tiền và ngày hoàn ứng. Từ 10 triệu đồng cần thêm Ban giám đốc.',
    [budget, date('hoan_ung', 'Ngày dự kiến hoàn ứng'), note],
    [lead, finance(), board(amount(10000000))],
  ],
  [
    'THANH_TOAN',
    'Đề nghị thanh toán',
    'Ghi số hóa đơn và đính kèm chứng từ nếu có. Từ 20 triệu đồng trình Ban giám đốc.',
    [
      field('nha_cung_cap', 'Nhà cung cấp'),
      field('hoa_don', 'Số hóa đơn'),
      date('ngay_chi', 'Ngày phát sinh'),
      budget,
      note,
    ],
    [lead, finance(), board(amount(20000000))],
  ],
  [
    'TANG_CA',
    'Đăng ký làm thêm giờ',
    'Quản lý duyệt kế hoạch làm thêm. Từ 4 giờ cần Nhân sự kiểm tra.',
    [date('ngay_lam', 'Ngày làm thêm'), field('so_gio', 'Số giờ làm thêm', 'NUMBER'), note],
    [lead, hr(condition('so_gio', 'GTE', 4))],
  ],
  [
    'CHAM_CONG',
    'Đề nghị điều chỉnh chấm công',
    'Gửi giờ vào và giờ ra thực tế để Nhân sự kiểm tra.',
    [
      date('ngay_lam', 'Ngày cần điều chỉnh'),
      field('gio_vao', 'Giờ vào (HH:mm)'),
      field('gio_ra', 'Giờ ra (HH:mm)'),
      reason,
    ],
    [lead, hr()],
  ],
  [
    'TRUY_CAP',
    'Đề nghị cấp quyền truy cập',
    'Quyền quản trị cần Ban giám đốc chấp thuận trước khi chuyển Công nghệ.',
    [
      field('he_thong', 'Tên hệ thống'),
      select('quyen', 'Mức quyền', 'Chỉ xem', 'Chỉnh sửa', 'Quản trị'),
      date('het_han', 'Ngày hết hạn'),
      reason,
    ],
    [lead, board(condition('quyen', 'EQ', 'Quản trị')), it()],
  ],
  [
    'SUA_CHUA',
    'Yêu cầu sửa chữa thiết bị',
    'Báo sự cố để một người phụ trách Công nghệ tiếp nhận.',
    [
      field('tai_san', 'Mã tài sản'),
      select('uu_tien', 'Mức độ', 'Bình thường', 'Khẩn cấp'),
      field('su_co', 'Hiện tượng và ảnh hưởng', 'TEXTAREA'),
    ],
    [step('Công nghệ tiếp nhận sự cố', ['bao', 'quan'], [], 'ANY', 2)],
  ],
  [
    'DAO_TAO',
    'Đăng ký đào tạo',
    'Nhân sự kiểm tra khóa học. Có học phí thì chuyển Tài chính, từ 5 triệu đồng trình Ban giám đốc.',
    [
      field('khoa_hoc', 'Tên khóa học'),
      field('don_vi', 'Đơn vị đào tạo'),
      date('ngay_hoc', 'Ngày bắt đầu'),
      budget,
      reason,
    ],
    [lead, hr(), finance(condition('so_tien', 'GT', 0)), board(amount(5000000))],
  ],
  [
    'TUYEN_DUNG',
    'Đề xuất tuyển dụng',
    'Đề xuất nhu cầu nhân sự. Tuyển mới ngoài kế hoạch cần phê duyệt ngân sách.',
    [
      field('vi_tri', 'Vị trí tuyển dụng'),
      field('so_luong', 'Số lượng', 'NUMBER'),
      select('ke_hoach', 'Kế hoạch nhân sự', 'Trong kế hoạch', 'Ngoài kế hoạch'),
      date('ngay_can', 'Ngày dự kiến nhận việc'),
      reason,
    ],
    [lead, hr(), finance(condition('ke_hoach', 'EQ', 'Ngoài kế hoạch')), board()],
  ],
];
module.exports = forms.map(([code, name, description, fields, steps]) => ({
  code,
  name,
  description,
  fields,
  steps,
  ...(['NGHI_PHEP', 'TU_XA'].includes(code) && {
    leaveDaysConfig: { startFieldKey: 'tu_ngay', endFieldKey: 'den_ngay', method: 'WEEKDAYS' },
  }),
  printConfig: {
    version: 1,
    layout: 'business',
    accent: 'navy',
    decoration: 'band',
    density: 'standard',
    economy: false,
    organization: 'CiooD',
    contact: '',
    recipient: 'Quản lý và các bộ phận liên quan',
    introduction: '',
    footer: 'Tài liệu nội bộ CiooD',
    signatures: ['Người đề nghị', 'Người phê duyệt'],
  },
}));
