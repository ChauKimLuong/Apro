import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '../src/database/database.service';
import { AuthorizationRepository } from '../src/authorization/authorization.repository';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('F-03 | Kiểm tra điều kiện nền, không thực thi ca nghiệp vụ', () => {
  const db = new DatabaseService(new ConfigService());
  const auth = new AuthorizationRepository(db);
  beforeAll(async () => {
    const [row] = await db.$queryRaw<
      { name: string }[]
    >`SELECT current_database() AS name`;
    expect(row.name).toBe('apro_ciood_qa_f03');
  });
  afterAll(() => db.$disconnect());
  it('Ánh xạ đúng 10 + 8 + 7 mã Excel', () => {
    const rows = JSON.parse(
      readFileSync(join(__dirname, 'f03-cases.json'), 'utf8'),
    ) as { id: string }[];
    expect(rows.map((r) => r.id)).toEqual(
      [10, 8, 7].flatMap((n, i) =>
        Array.from(
          { length: n },
          (_, j) => 'TC-US-0' + (6 + i) + '-' + String(j + 1).padStart(2, '0'),
        ),
      ),
    );
  });
  it('Quản trị có đủ quyền chuẩn bị và kiểm tra phân công', async () => {
    const admin = await db.user.findUniqueOrThrow({
      where: { email: 'qa.f03.admin@example.com' },
      select: { id: true, assignments: { select: { id: true } } },
    });
    for (const code of ['USER_VIEW', 'USER_UPDATE', 'ROLE_ASSIGN'] as const)
      expect(
        await auth.hasGlobalPermission(admin.id, admin.assignments[0].id, code),
      ).toBe(true);
  });
  it('Phân biệt tài khoản chưa có phân công và phân công chưa có quyền', async () => {
    const empty = await db.user.findUniqueOrThrow({
      where: { email: 'qa.f03.empty@example.com' },
      select: { assignments: { select: { id: true } } },
    });
    expect(empty.assignments).toHaveLength(0);
    const candidate = await db.user.findUniqueOrThrow({
      where: { email: 'qa.f03.candidate@example.com' },
      select: { assignments: { select: { id: true } } },
    });
    expect(candidate.assignments).toHaveLength(1);
    expect(
      await db.roleAssignment.count({
        where: { employeeAssignmentId: candidate.assignments[0].id },
      }),
    ).toBe(0);
  });
  it('Ba mã hồ sơ phân biệt, đủ lần chạy và nhiệm vụ chờ', async () => {
    const rows = await db.request.findMany({
      select: {
        id: true,
        status: true,
        currentRound: true,
        stepRuns: {
          select: { status: true, tasks: { select: { status: true } } },
        },
      },
    });
    expect(new Set(rows.map((r) => r.id.slice(0, 8))).size).toBe(3);
    for (const row of rows)
      expect(row).toMatchObject({
        status: 'PENDING',
        currentRound: 1,
        stepRuns: [{ status: 'RUNNING', tasks: [{ status: 'PENDING' }] }],
      });
  });
  it('Không có phiên, mã đặt lại mật khẩu hoặc lịch ủy quyền', async () => {
    expect(
      await Promise.all([
        db.authSession.count(),
        db.passwordResetCode.count(),
        db.approvalDelegation.count(),
      ]),
    ).toEqual([0, 0, 0]);
  });
});
