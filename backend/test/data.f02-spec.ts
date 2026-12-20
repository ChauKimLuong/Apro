import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '../src/database/database.service';
import { AuthorizationRepository } from '../src/authorization/authorization.repository';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('F-02 | Chỉ kiểm tra dữ liệu nền', () => {
  const db = new DatabaseService(new ConfigService());
  const permissions = new AuthorizationRepository(db);
  beforeAll(async () => {
    const [target] = await db.$queryRaw<
      { name: string }[]
    >`SELECT current_database() AS name`;
    expect(target.name).toBe('apro_ciood_qa_f02');
  });
  afterAll(() => db.$disconnect());
  it.each([
    ['admin', true, true, true, true],
    ['orgview', true, false, false, false],
    ['userview', false, false, true, false],
  ] as const)(
    'Quyền thực tế của %s',
    async (key, view, manage, people, update) => {
      const u = await db.user.findUniqueOrThrow({
        where: { email: 'qa.f02.' + key + '@example.com' },
        select: { id: true, assignments: { select: { id: true } } },
      });
      expect(u.assignments).toHaveLength(1);
      const has = (
        code: Parameters<AuthorizationRepository['hasGlobalPermission']>[2],
      ) => permissions.hasGlobalPermission(u.id, u.assignments[0].id, code);
      expect(await has('ORGANIZATION_VIEW')).toBe(view);
      expect(await has('ORGANIZATION_MANAGE')).toBe(manage);
      expect(await has('USER_VIEW')).toBe(people);
      expect(await has('USER_UPDATE')).toBe(update);
    },
  );
  it('Đủ mã ca US-04 và US-05, không lặp', () => {
    const rows = JSON.parse(
      readFileSync(join(__dirname, 'f02-cases.json'), 'utf8'),
    ) as { id: string }[];
    const expected = [24, 28].flatMap((count, i) =>
      Array.from(
        { length: count },
        (_, j) => 'TC-US-0' + (i + 4) + '-' + String(j + 1).padStart(2, '0'),
      ),
    );
    expect(rows.map((t) => t.id)).toEqual(expected);
  });
  it('Hai ràng buộc chống tự tham chiếu còn hiệu lực', async () => {
    const checks = await db.$queryRaw<
      { conname: string }[]
    >`SELECT conname::text AS conname FROM pg_constraint WHERE convalidated AND conname IN ('ck_units_parent_not_self','ck_assignments_manager_not_self') ORDER BY conname`;
    expect(checks.map((x) => x.conname)).toEqual([
      'ck_assignments_manager_not_self',
      'ck_units_parent_not_self',
    ]);
  });
});
