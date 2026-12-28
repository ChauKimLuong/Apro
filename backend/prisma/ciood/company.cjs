const { hash } = require('bcrypt');
const { randomBytes, createHmac } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { seedDefaultRoleCatalog } = require('../seed-roles.cjs');
const { presets, fields } = require('../seed-presets.json');

const units = {
  board: ['CiooD'],
  hr: ['Phòng Nhân sự', 'board'],
  finance: ['Phòng Tài chính', 'board'],
  tech: ['Phòng Công nghệ', 'board'],
  product: ['Nhóm Sản phẩm', 'tech'],
  sales: ['Phòng Kinh doanh', 'board'],
  support: ['Nhóm Chăm sóc khách hàng', 'sales'],
};
// Reporting lines are linked after all primary assignments exist.
const people = [
  [
    'minh',
    'Nguyễn Hoàng Minh',
    'board',
    'Giám đốc',
    '',
    'EXECUTIVE',
    'REQUEST_APPROVER SLA_VIEWER AUDIT_VIEWER SYSTEM_ADMIN DELEGATION_RECIPIENT',
  ],
  [
    'van',
    'Lê Thanh Vân',
    'board',
    'Phó giám đốc vận hành',
    'minh',
    'EXECUTIVE',
    'REQUEST_APPROVER SLA_VIEWER',
  ],
  ['an', 'Phạm Quốc An', 'tech', 'Quản trị hệ thống', 'quan', 'STAFF', 'SYSTEM_ADMIN'],
  [
    'lan',
    'Trần Ngọc Lan',
    'hr',
    'Trưởng phòng Nhân sự',
    'van',
    'MANAGER',
    'REQUEST_APPROVER HR_OPERATOR ORGANIZATION_MANAGER FORM_PUBLISHER',
  ],
  [
    'mai',
    'Vũ Thanh Mai',
    'hr',
    'Chuyên viên nhân sự',
    'lan',
    'STAFF',
    'REQUEST_APPROVER HR_OPERATOR FORM_DESIGNER',
  ],
  [
    'tram',
    'Đặng Thu Trâm',
    'finance',
    'Kế toán trưởng',
    'minh',
    'MANAGER',
    'REQUEST_APPROVER PURCHASE_COUNCIL SLA_VIEWER',
  ],
  ['huy', 'Phan Đức Huy', 'finance', 'Kế toán thanh toán', 'tram', 'STAFF', 'REQUEST_APPROVER'],
  ['nhu', 'Ngô Quỳnh Như', 'finance', 'Kiểm soát viên', 'tram', 'STAFF', 'AUDIT_VIEWER'],
  [
    'quan',
    'Trần Minh Quân',
    'tech',
    'Trưởng phòng Công nghệ',
    'van',
    'MANAGER',
    'REQUEST_APPROVER PURCHASE_COUNCIL WORKFLOW_MANAGER',
  ],
  ['bao', 'Võ Gia Bảo', 'tech', 'Chuyên viên hạ tầng', 'quan', 'STAFF', 'REQUEST_APPROVER'],
  ['khoa', 'Đỗ Anh Khoa', 'product', 'Trưởng nhóm Sản phẩm', 'quan', 'LEADER', 'REQUEST_APPROVER'],
  ['linh', 'Nguyễn Mỹ Linh', 'product', 'Thiết kế sản phẩm', 'khoa', 'STAFF', 'FORM_DESIGNER'],
  ['tuan', 'Phạm Anh Tuấn', 'product', 'Kỹ sư phần mềm', 'khoa', 'STAFF', ''],
  ['yen', 'Bùi Hải Yến', 'product', 'Kỹ sư kiểm thử', 'khoa', 'STAFF', ''],
  [
    'dung',
    'Lê Tiến Dũng',
    'sales',
    'Trưởng phòng Kinh doanh',
    'minh',
    'MANAGER',
    'REQUEST_APPROVER SLA_VIEWER',
  ],
  ['ha', 'Nguyễn Thu Hà', 'sales', 'Chuyên viên kinh doanh', 'dung', 'STAFF', ''],
  ['phuc', 'Trịnh Hoàng Phúc', 'sales', 'Chuyên viên kinh doanh', 'dung', 'STAFF', 'DELEGATION_RECIPIENT'],
  ['vy', 'Lý Thảo Vy', 'support', 'Trưởng nhóm CSKH', 'dung', 'LEADER', 'REQUEST_APPROVER'],
  ['nam', 'Trương Hoài Nam', 'support', 'Chuyên viên CSKH', 'vy', 'STAFF', ''],
  ['ngan', 'Phan Kim Ngân', 'support', 'Chuyên viên CSKH', 'vy', 'STAFF', ''],
];
const email = (key) => key + '@ciood.test';
const dir = process.env.CIOOD_PRIVATE_DIR;
function password(key) {
  const override = path.join(dir, 'demo-password.txt');
  if (fs.existsSync(override)) {
    const value = fs.readFileSync(override, 'utf8').trim();
    if (value.length < 12 || Buffer.byteLength(value) > 72)
      throw Error('Mật khẩu demo cần ít nhất 12 ký tự và tối đa 72 byte.');
    return value;
  }
  const secret = fs.readFileSync(path.join(dir, 'seed.key'));
  return 'Cd!' + createHmac('sha256', secret).update(key).digest('hex').slice(0, 12) + '7';
}
async function setup(db) {
  if ((await db.user.count()) || (await db.organizationalUnit.count()))
    throw Error('Cần database trống dành riêng cho CiooD.');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, 'seed.key');
  if (!fs.existsSync(file)) fs.writeFileSync(file, randomBytes(32), { flag: 'wx', mode: 0o600 });
  const passwords = await Promise.all(people.map(([key]) => hash(password(key), 10)));
  await db.$transaction(
    async (tx) => {
      const roles = await seedDefaultRoleCatalog(tx);
      roles.PURCHASE_COUNCIL = await tx.systemRole.create({
        data: {
          code: 'PURCHASE_COUNCIL',
          name: 'Hội đồng mua sắm',
          description: 'Thẩm định kỹ thuật và ngân sách cho đề nghị mua sắm từ 5 triệu đồng.',
          rolePermissions: {
            create: ['REQUEST_APPROVE', 'REQUEST_REJECT'].map((code) => ({
              permission: { connect: { code } },
            })),
          },
        },
      });
      await tx.formPreset.createMany({ data: presets, skipDuplicates: true });
      await tx.formPresetField.createMany({ data: fields, skipDuplicates: true });
      await tx.workplaceSetting.upsert({
        where: { id: 1 },
        create: {
          id: 1,
          settings: {
            quota: 200,
            retention: 180,
            business: true,
            start: 8,
            end: 17,
            holidays: [],
            makeup: [],
          },
        },
        update: {},
      });
      const org = {},
        positions = {},
        assigned = {};
      for (const [key, [name, parent]] of Object.entries(units))
        org[key] = (
          await tx.organizationalUnit.create({
            data: {
              name,
              parentId: org[parent],
              type: !parent ? 'COMPANY' : parent === 'board' ? 'DEPARTMENT' : 'TEAM',
            },
          })
        ).id;
      for (const [i, [key, fullName, unit, title, , type, grants]] of people.entries()) {
        const startedAt = new Date(Date.now() - (730 - i * 28) * 86400000);
        const user = await tx.user.create({
          data: { email: email(key), fullName, passwordHash: passwords[i], status: 'ACTIVE' },
        });
        await tx.$executeRaw`UPDATE users SET employee_code=upper(employee_code_base(full_name, ${startedAt}::timestamptz)) WHERE id=${user.id}::uuid`;
        positions[title] ??= (await tx.position.create({ data: { name: title, type, organizationalUnitId: org[unit] } })).id;
        const a = await tx.employeeAssignment.create({
          data: {
            userId: user.id,
            organizationalUnitId: org[unit],
            positionId: positions[title],
            type: 'OFFICIAL',
            startedAt,
            isPrimary: true,
          },
        });
        assigned[key] = a.id;
        for (const role of ['REQUESTER', ...grants.split(' ').filter(Boolean)]) {
          const local =
            (key !== 'minh' && ['REQUESTER', 'DELEGATION_RECIPIENT'].includes(role)) ||
            (['dung', 'khoa', 'vy'].includes(key) && ['REQUEST_APPROVER', 'SLA_VIEWER'].includes(role));
          await tx.roleAssignment.create({
            data: {
              employeeAssignmentId: a.id,
              systemRoleId: roles[role].id,
              scopeType: local ? 'ORGANIZATIONAL_UNIT' : 'GLOBAL',
              validFrom: startedAt,
            },
          });
        }
      }
      for (const [key, , , , manager] of people)
        if (manager)
          await tx.employeeAssignment.update({
            where: { id: assigned[key] },
            data: { managerAssignmentId: assigned[manager] },
          });
    },
    { timeout: 30000 },
  );
}
module.exports = { setup, email, password, people, dir };
