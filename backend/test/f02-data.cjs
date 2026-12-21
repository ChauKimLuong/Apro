// Public coordinates only. No passwords in the fixture manifest.
const T = '2026-12-01T02:00:00.000Z';
const start = '2026-01-01T00:00:00.000Z';
const units = [
  ['C', 'Công ty F02', 'COMPANY'],
  ['K', 'Khối vận hành', 'DIVISION', 'C'],
  ['K2', 'Khối dịch vụ', 'DIVISION', 'C'],
  ['P', 'Phòng kế hoạch', 'DEPARTMENT', 'K'],
  ['Q', 'Phòng dịch vụ', 'DEPARTMENT', 'K2'],
  ['N', 'Nhóm kế hoạch', 'TEAM', 'P'],
  ['empty', 'Nhóm trống', 'TEAM', 'Q'],
  ['busy', 'Nhóm đang làm việc', 'TEAM', 'Q'],
  ['off', 'Phòng tạm ngừng', 'DEPARTMENT', 'K', 'INACTIVE'],
  ['offTeam', 'Nhóm tạm ngừng', 'TEAM', 'off', 'INACTIVE'],
  ['direct', 'Phòng trực thuộc công ty', 'DEPARTMENT', 'C'],
  ['directTeam', 'Nhóm trực thuộc phòng', 'TEAM', 'direct'],
];
const positions = [
  ['staff', 'Chuyên viên F02', 'STAFF'],
  ['lead', 'Trưởng nhóm F02', 'LEADER'],
  ['manager', 'Trưởng phòng F02', 'MANAGER'],
  ['director', 'Giám đốc F02', 'EXECUTIVE'],
  ['acting', 'Quản lý tạm quyền F02', 'MANAGER'],
  ['off', 'Chuyên viên tạm ngừng', 'STAFF', 'INACTIVE'],
];
const people = {
  admin: 'Quản trị F02',
  orgview: 'Người xem cơ cấu',
  userview: 'Người xem nhân sự',
  newuser: 'Nguyễn An Nhiên',
  worker: 'Trần Minh Hạ',
  boss: 'Phạm Thanh Sơn',
  chief: 'Lý Thư Hà',
  peer: 'Đặng Bảo Anh',
  other: 'Võ Hoàng Nam',
  locked: 'Ngô Bình Minh',
  acting: 'Trương Minh Tú',
  starts: 'Hà Mai Chi',
  ends: 'Lê Vân Anh',
};
// Key, employee, unit, position, direct manager assignment, type, start, end
const assignments = [
  ['admin', 'admin', 'C', 'director'],
  ['orgview', 'orgview', 'Q', 'staff'],
  ['userview', 'userview', 'Q', 'staff'],
  ['chief', 'chief', 'C', 'director'],
  ['boss', 'boss', 'K', 'manager', 'chief'],
  ['worker', 'worker', 'busy', 'staff', 'boss'],
  ['second', 'worker', 'Q', 'lead', null, 'CONCURRENT'],
  ['peer', 'peer', 'Q', 'staff'],
  ['other', 'other', 'K2', 'manager'],
  ['locked', 'locked', 'Q', 'manager'],
  ['actingBase', 'acting', 'Q', 'staff'],
  ['acting', 'acting', 'busy', 'acting', null, 'TEMPORARY'],
  ['starts', 'starts', 'Q', 'manager', null, 'OFFICIAL', T],
  ['ends', 'ends', 'Q', 'manager', null, 'OFFICIAL', start, T],
];
function keys(list, group) {
  return Object.fromEntries(
    list.map(([key], i) => [
      key,
      'fa02abcd-000' + group + '-4000-8000-' + String(i + 1).padStart(12, '0'),
    ]),
  );
}
const id = {
  unit: keys(units, 1),
  position: keys(positions, 2),
  user: keys(Object.entries(people), 3),
  assignment: keys(assignments, 4),
  missing: 'fa02abcd-ffff-4000-8000-ffffffffffff',
};
const roles = {
  admin: 'SYSTEM_ADMIN',
  orgview: 'F02_ORG_VIEW',
  userview: 'F02_USER_VIEW',
};
const email = (k) => 'qa.f02.' + k + '@example.com';
const passwordKey = (k) => 'F02_' + k.toUpperCase() + '_PASSWORD';
const fixtures = {
  organizationalUnit: units.map(
    ([key, name, type, parent, status = 'ACTIVE']) => ({
      id: id.unit[key],
      name,
      type,
      parentId: id.unit[parent] ?? null,
      status,
    }),
  ),
  position: positions.map(([key, name, type, status = 'ACTIVE']) => ({
    id: id.position[key],
    name,
    type,
    status,
  })),
  user: Object.entries(people).map(([k, fullName]) => ({
    id: id.user[k],
    fullName,
    email: email(k),
    status: k === 'locked' ? 'LOCKED' : 'ACTIVE',
    temporaryPasswordExpiresAt: null,
  })),
  employeeAssignment: assignments.map(
    ([k, u, d, j, m, type = 'OFFICIAL', from = start, to]) => ({
      id: id.assignment[k],
      userId: id.user[u],
      organizationalUnitId: id.unit[d],
      positionId: id.position[j],
      managerAssignmentId: id.assignment[m] ?? null,
      type,
      isPrimary: type === 'OFFICIAL',
      startedAt: new Date(from),
      endedAt: to ? new Date(to) : null,
    }),
  ),
};
function caseData(code) {
  const row = require('./f02-cases.json').find((t) => t.id === code);
  if (!row) throw Error('Mã ca không tồn tại: ' + code);
  const refs = {};
  for (const [key, path] of Object.entries(row.refs)) {
    const [group, alias] = path.split('.');
    const value = path === 'missing' ? id.missing : id[group]?.[alias];
    if (!value) throw Error(code + ' thiếu ' + path);
    refs[key] = value;
  }
  if (!(row.actor in roles) && !['mock', 'sql'].includes(row.actor))
    throw Error('Sai tác nhân: ' + code);
  return {
    ...row,
    refs,
    actorAssignmentId: id.assignment[row.actor],
    at: row.clock === 'T' ? new Date(T) : undefined,
  };
}
module.exports = {
  id,
  T,
  start,
  fixtures,
  people,
  roles,
  email,
  passwordKey,
  caseData,
};
