import { expect } from '@jest/globals';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/database/database.service';
import { createValidationPipe } from '../src/common/pipes/app-validation.pipe';

type Ref = Record<string, string>;
const { caseData, id, T, H } = createRequire(__filename)('./f03-data.cjs') as {
  caseData: (code: string) => { title: string; refs: Ref; at?: Date };
  T: Date;
  H: Date;
  id: { assignment: Ref; user: Ref; position: Ref; unit: Ref };
};
function tc(n: number, run: (refs: Ref) => Promise<void>) {
  const code = 'TC-US-06-' + String(n).padStart(2, '0');
  const row = caseData(code);
  it(code + ' | ' + row.title, () => run(row.refs), n === 1 ? 180000 : 15000);
}

describe('F-03 | US-06 | BR-11', () => {
  let app: INestApplication<App>, db: DatabaseService;
  const root = '/employee-assignments',
    header = 'X-Employee-Assignment-Id';
  const all = () => db.employeeAssignment.findMany({ orderBy: { id: 'asc' } });
  let base: Awaited<ReturnType<typeof all>> | undefined;
  async function session(k: string) {
    const a = request.agent(app.getHttpServer());
    await a
      .post('/auth/login')
      .send({
        email: 'qa.f03.' + k + '@example.com',
        password: process.env['F03_' + k.toUpperCase() + '_PASSWORD'],
      })
      .expect(200);
    return a.set(header, id.assignment[k]);
  }
  let admin: Awaited<ReturnType<typeof session>>;
  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = mod.createNestApplication<INestApplication<App>>();
    app.use(cookieParser());
    app.useGlobalPipes(createValidationPipe());
    await app.listen(0, '127.0.0.1');
    db = app.get(DatabaseService);
    const [row] = await db.$queryRaw<
      { name: string }[]
    >`select current_database() as name`;
    expect(row.name).toBe('apro_ciood_qa_f03');
    expect(await db.authSession.count()).toBe(0);
    const initial = await all();
    expect(initial).toHaveLength(18);
    base = initial;
    admin = await session('admin');
  }, 30000);
  afterEach(async () => {
    jest.useRealTimers();
    if (!base) return;
    const prior = base;
    await db.$transaction(async (tx) => {
      const changed = await tx.employeeAssignment.findMany({
        where: {
          userId: {
            in: ['single', 'transfer', 'empty', 'manager'].map(
              (k) => id.user[k],
            ),
          },
        },
      });
      for (const a of changed.filter(
        (a) => !prior.some((p) => p.id === a.id),
      )) {
        await tx.roleAssignment.deleteMany({
          where: { employeeAssignmentId: a.id },
        });
        await tx.employeeAssignment.delete({ where: { id: a.id } });
      }
      for (const a of changed) {
        const old = prior.find((p) => p.id === a.id);
        if (old && old.endedAt?.getTime() !== a.endedAt?.getTime())
          await tx.employeeAssignment.update({
            where: { id: a.id },
            data: { endedAt: old.endedAt },
          });
      }
    });
    expect(await all()).toEqual(base);
  });
  afterAll(async () => {
    try {
      if (base)
        await db.authSession.deleteMany({
          where: {
            userId: {
              in: ['admin', 'dual', 'single', 'window', 'moved'].map(
                (k) => id.user[k],
              ),
            },
          },
        });
    } finally {
      await app?.close();
    }
  });
  tc(1, async ({ A, B }) => {
    const { stdout } = await promisify(execFile)(
      process.execPath,
      ['tests/assignment-f03.mjs'],
      {
        cwd: resolve(__dirname, '../../frontend'),
        timeout: 150000,
        env: {
          ...process.env,
          NODE_ENV: 'development',
          NEXT_TELEMETRY_DISABLED: '1',
          APRO_ENV: 'qa',
          APRO_API_URL: await app.getUrl(),
          F03_A: A,
          F03_B: B,
        },
      },
    );
    const result = JSON.parse(stdout.split('F03_UI ')[1].split('\n')[0]) as {
      labels: string[];
      changes: string[];
    };
    expect(result.changes).toEqual(['A', 'B', 'reload B', 'A']);
    expect(result.labels[0]).toMatch(/phân công chính/i);
    expect(result.labels[1]).toMatch(/kiêm nhiệm/i);
  });
  const add = (
    kind: string,
    userId: string,
    organizationalUnitId: string,
    positionId: string,
  ) =>
    admin
      .post(root + '/' + kind)
      .send({ userId, organizationalUnitId, positionId });
  tc(2, async ({ U, A, B, job }) => {
    const res = await add('concurrent', U, B, job).expect(201);
    expect(res.body).toHaveProperty('code', 'CONCURRENT_ASSIGNMENT_CREATED');
    const me = await (await session('single')).get(root + '/me').expect(200);
    expect((me.body as { data: unknown[] }).data).toHaveLength(2);
    expect((me.body as { data: unknown[] }).data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: A, isPrimary: true, canAct: true }),
        expect.objectContaining({
          id: (res.body as { data: { id: string } }).data.id,
          isPrimary: false,
          type: 'CONCURRENT',
          canAct: true,
          organizationalUnit: expect.objectContaining({ id: B }),
          position: expect.objectContaining({ id: job }),
        }),
      ]),
    );
  });
  tc(3, async ({ U, B, job }) => {
    const res = await add('primary', U, B, job).expect(409);
    expect(res.body).toHaveProperty('code', 'PRIMARY_ASSIGNMENT_EXISTS');
    expect(
      await db.employeeAssignment.count({
        where: { userId: U, isPrimary: true, endedAt: null },
      }),
    ).toBe(1);
    expect(await all()).toEqual(base);
  });
  tc(4, async ({ U, A, job }) => {
    const res = await add('concurrent', U, A, job).expect(409);
    expect(res.body).toHaveProperty('code', 'ASSIGNMENT_DUPLICATES_PRIMARY');
    expect(await all()).toEqual(base);
  });
  tc(5, async ({ A, B }) => {
    jest.useFakeTimers({
      now: +T - 1,
      doNotFake: [
        'hrtime',
        'nextTick',
        'performance',
        'queueMicrotask',
        'setImmediate',
        'clearImmediate',
        'setInterval',
        'clearInterval',
        'setTimeout',
        'clearTimeout',
      ],
    });
    const u = await session('window');
    for (const at of [+T - 1, +T, +H - 1, +H]) {
      jest.setSystemTime(at);
      const res = await u.get(root + '/me').expect(200);
      expect(
        (res.body as { data: { id: string }[] }).data.map((r) => r.id),
      ).toEqual(at >= +T && at < +H ? [A, B] : [A]);
    }
  });
  tc(6, async ({ U, B, job }) => {
    const res = await add('concurrent', U, B, job).expect(409);
    expect(res.body).toHaveProperty('code', 'PRIMARY_ASSIGNMENT_REQUIRED');
    expect(await db.employeeAssignment.count({ where: { userId: U } })).toBe(0);
  });
  const move = (a: string, organizationalUnitId: string, positionId: string) =>
    admin
      .patch(root + '/' + a + '/transfer')
      .send({ organizationalUnitId, positionId });
  tc(7, async ({ A, B, job }) => {
    const res = await move(A, B, job).expect(200);
    expect(res.body).toHaveProperty('code', 'PRIMARY_ASSIGNMENT_TRANSFERRED');
    const rows = await db.employeeAssignment.findMany({
      where: { userId: id.user.transfer },
    });
    expect(rows).toHaveLength(2);
    const prev = rows.find((a) => a.id === A),
      next = rows.find((a) => a.id !== A);
    expect(next).toMatchObject({
      isPrimary: true,
      organizationalUnitId: B,
      positionId: job,
      endedAt: null,
    });
    expect(prev?.endedAt).toEqual(next?.startedAt);
  });
  tc(8, async ({ A, B, form }) => {
    const u = await session('moved');
    for (const key of [A, B]) {
      const res = await u
        .get(root + '/me/access')
        .set(header, key)
        .expect(200);
      expect(
        (res.body as { data: { assignmentId: string }[] }).data.map(
          (r) => r.assignmentId,
        ),
      ).toEqual([B]);
      expect(
        (res.body as { data: { roles: unknown[] }[] }).data[0].roles,
      ).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            permissions: expect.arrayContaining([
              expect.objectContaining({ code: 'REQUEST_CREATE' }),
            ]),
          }),
        ]),
      );
    }
    const before = await db.request.count();
    const denied = await u
      .post('/requests')
      .set(header, A)
      .send({
        formTemplateId: form,
        templateVersion: 1,
        values: { noi_dung: 'QA06' },
      })
      .expect(403);
    expect((denied.body as { code: string }).code).toMatch(
      /^REQUEST_(DRAFT_ASSIGNMENT_UNAVAILABLE|CREATE_FORBIDDEN)$/,
    );
    expect(await db.request.count()).toBe(before);
  });
  tc(9, async ({ A, B, job, task }) => {
    const read = () =>
      db.approvalTask.findUniqueOrThrow({ where: { id: task } });
    const old = await read();
    expect(old).toMatchObject({ status: 'PENDING', assigneeAssignmentId: A });
    const res = await move(A, B, job).expect(409);
    expect(res.body).toHaveProperty('code', 'ASSIGNMENT_HAS_DEPENDENCIES');
    expect(await all()).toEqual(base);
    expect(await read()).toEqual(old);
  });
  tc(10, async ({ U, A, B }) => {
    const res = await admin
      .get(root + '/history')
      .query({ userId: U })
      .expect(200);
    const prev = base!.find((a) => a.id === A)!;
    expect((res.body as { data: unknown[] }).data).toHaveLength(1);
    expect((res.body as { data: unknown[] }).data[0]).toMatchObject({
      id: A,
      organizationalUnit: { id: prev.organizationalUnitId },
      position: { id: prev.positionId },
      endedAt: prev.endedAt!.toISOString(),
    });
    expect((res.body as { data: { id: string }[] }).data[0].id).not.toBe(B);
  });
});
