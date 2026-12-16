const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const day = 86400000;
const today = new Date(Date.now() + 7 * 3600000);
const monday = Date.UTC(
  today.getUTCFullYear(),
  today.getUTCMonth(),
  today.getUTCDate() + 8 - (today.getUTCDay() || 7),
);
const date = (n) => new Date(monday + n * day).toISOString().slice(0, 10);
const leave = (n, reason, start = 0) => ({
  loai_nghi: 'Phép năm',
  tu_ngay: date(start),
  den_ngay: date(start + n - 1),
  ban_giao: 'Trịnh Hoàng Phúc',
  ly_do: reason,
});
const buy = (thiet_bi, so_tien, ly_do) => ({ thiet_bi, so_luong: 1, so_tien, ly_do });
const trip = (diem_den, so_tien, pham_vi = 'Trong nước') => ({
  pham_vi,
  diem_den,
  tu_ngay: date(7),
  den_ngay: date(9),
  so_tien,
  muc_dich: 'Khảo sát nhu cầu triển khai tại văn phòng đối tác',
});
const examples = [
  ['ha', 'NGHI_PHEP', leave(1, 'Khám sức khỏe định kỳ', -28), 'dung'],
  ['tuan', 'MUA_SAM', buy('Màn hình 27 inch', 4200000, 'Thay màn hình lỗi hiển thị'), 'khoa huy'],
  ['phuc', 'CONG_TAC', trip('Đà Nẵng', 6500000), 'dung tram'],
  [
    'linh',
    'TRUY_CAP',
    {
      he_thong: 'Thư viện thiết kế',
      quyen: 'Chỉnh sửa',
      het_han: date(90),
      ly_do: 'Cập nhật bộ nhận diện sản phẩm',
    },
    'khoa bao',
  ],
  [
    'yen',
    'TU_XA',
    {
      tu_ngay: date(-14),
      den_ngay: date(-13),
      dia_diem: 'Thủ Đức',
      ke_hoach: 'Kiểm thử hồi quy và tổng hợp lỗi bản phát hành',
    },
    'khoa',
  ],
  [
    'nam',
    'CHAM_CONG',
    {
      ngay_lam: date(-23),
      gio_vao: '08:00',
      gio_ra: '17:00',
      ly_do: 'Máy chấm công ngừng hoạt động buổi sáng',
    },
    'vy mai',
  ],
  [
    'ha',
    'MUA_SAM',
    buy('Máy tính xách tay', 18500000, 'Trình diễn phần mềm trực tiếp tại doanh nghiệp'),
    'dung tram quan minh',
  ],
  [
    'ngan',
    'TANG_CA',
    { ngay_lam: date(-12), so_gio: 4, noi_dung: 'Hỗ trợ khách hàng sau đợt nâng cấp' },
    'vy lan',
  ],
  [
    'bao',
    'SUA_CHUA',
    { tai_san: 'CD-PRN-03', uu_tien: 'Bình thường', su_co: 'Máy in tầng hai thường xuyên kẹt giấy' },
    'quan',
  ],
  [
    'phuc',
    'TAM_UNG',
    { so_tien: 12500000, hoan_ung: date(5), noi_dung: 'Tạm ứng chi phí tổ chức hội nghị khách hàng' },
    'dung tram van',
  ],
  [
    'ngan',
    'DAO_TAO',
    {
      khoa_hoc: 'Nghiệp vụ bảo hiểm lao động',
      don_vi: 'Trung tâm Đào tạo Việt',
      ngay_hoc: date(16),
      so_tien: 0,
      ly_do: 'Cập nhật thủ tục kê khai',
    },
    'vy lan',
  ],
  [
    'phuc',
    'THANH_TOAN',
    {
      nha_cung_cap: 'Văn phòng phẩm Sao Mai',
      hoa_don: 'SM-2411',
      ngay_chi: date(-14),
      so_tien: 1850000,
      noi_dung: 'Bổ sung giấy in và mực máy photocopy',
    },
    'dung tram',
  ],
  [
    'dung',
    'TUYEN_DUNG',
    {
      vi_tri: 'Chuyên viên phát triển thị trường',
      so_luong: 2,
      ke_hoach: 'Ngoài kế hoạch',
      ngay_can: date(35),
      ly_do: 'Mở rộng tệp khách hàng miền Trung',
    },
    'minh lan tram van',
  ],
  ['ha', 'NGHI_PHEP', leave(3, 'Giải quyết công việc gia đình', -7), 'dung mai'],
  [
    'linh',
    'MUA_SAM',
    buy('Máy tính bảng', 23000000, 'Thử nghiệm giao diện cảm ứng'),
    '!khoa',
    'REJECTED',
    'Đội dự án đã có thiết bị dùng chung. Vui lòng đăng ký mượn.',
  ],
  ['tuan', 'TANG_CA', { ngay_lam: date(2), so_gio: 3, noi_dung: 'Kiểm tra gói triển khai' }, '', 'CANCELLED'],
  [
    'ha',
    'THANH_TOAN',
    {
      nha_cung_cap: 'In ấn Ánh Dương',
      hoa_don: 'AD-1026',
      ngay_chi: date(-5),
      so_tien: 3200000,
      noi_dung: 'In tài liệu giới thiệu sản phẩm',
    },
    'dung ?tram',
    'NEEDS_REVISION',
    'Vui lòng đính kèm bản chụp hóa đơn và biên bản bàn giao.',
  ],
  [
    'ha',
    'TAM_UNG',
    { so_tien: 4000000, hoan_ung: date(15), noi_dung: 'Chi phí tiếp khách tại hội thảo' },
    '',
    'DRAFT',
  ],
  [
    'linh',
    'SUA_CHUA',
    {
      tai_san: 'CD-LT-014',
      uu_tien: 'Khẩn cấp',
      su_co: 'Máy tính không nhận màn hình ngoài khi họp với khách hàng',
    },
    '',
    'PENDING',
  ],
  ['phuc', 'CONG_TAC', trip('Singapore', 8500000, 'Nước ngoài'), 'dung huy', 'PENDING'],
  [
    'yen',
    'DAO_TAO',
    {
      khoa_hoc: 'Kiểm thử tự động',
      don_vi: 'Học viện Công nghệ',
      ngay_hoc: date(14),
      so_tien: 6800000,
      ly_do: 'Chuẩn hóa quy trình kiểm thử',
    },
    'khoa',
    'PENDING',
  ],
  [
    'ha',
    'MUA_SAM',
    buy('Máy chiếu di động', 8500000, 'Phục vụ hội thảo và trình bày tại văn phòng khách hàng'),
    'dung',
    'PENDING',
  ],
  ['ha', 'NGHI_PHEP', leave(5, 'Nghỉ phép năm cùng gia đình', 14), '', 'PENDING'],
  [
    'nam',
    'TU_XA',
    {
      tu_ngay: date(7),
      den_ngay: date(9),
      dia_diem: 'Biên Hòa',
      ke_hoach: 'Trực tổng đài và cập nhật hồ sơ khách hàng',
    },
    '',
    'PENDING',
  ],
];
async function examplesFor(ctx, rows = examples) {
  const { db, ids, call } = ctx;
  const forms = Object.fromEntries((await db.formTemplate.findMany()).map((f) => [f.code, f]));
  const created = [];
  for (const [key, code, values, actions, status = 'APPROVED', reason] of rows) {
    const t = forms[code],
      body = { formTemplateId: t.id, templateVersion: t.version, values };
    const draft = status === 'DRAFT';
    const { request } = await call(
      key,
      'POST',
      draft ? '/requests' : '/requests/submit',
      draft ? body : { ...body, requestId: randomUUID() },
    );
    const requestId = request.id;
    for (const action of actions.split(' ').filter(Boolean)) {
      const person = action.replace(/^[!?]/, '');
      const task = await db.approvalTask.findFirst({
        where: { requestId, assigneeAssignmentId: ids[person], status: 'PENDING' },
      });
      assert(task, code + ' thiếu nhiệm vụ của ' + person);
      const verb = action.startsWith('!')
        ? 'reject'
        : action.startsWith('?')
          ? 'request-revision'
          : 'approve';
      await call(
        person,
        'POST',
        '/approval-tasks/' + task.id + '/' + verb,
        verb === 'approve' ? { comment: 'Đã kiểm tra và đồng ý.' } : { reason },
      );
    }
    if (status === 'CANCELLED')
      await call(key, 'PATCH', '/requests/' + requestId + '/cancel', { expectedStatus: 'PENDING' });
    const actual = await db.request.findUniqueOrThrow({ where: { id: requestId } });
    assert.equal(actual.status, status, code + ' ' + key);
    assert.equal(await db.workflowStepRun.count({ where: { requestId, status: 'BLOCKED' } }), 0);
    assert.equal(
      (await db.approvalTask.count({ where: { requestId, status: 'PENDING' } })) > 0,
      status === 'PENDING',
    );
    console.log('PASS', key, code, status);
    created.push(actual);
  }
  return created;
}
module.exports = examplesFor;
module.exports.fixtures = { leave, buy, trip, date };
