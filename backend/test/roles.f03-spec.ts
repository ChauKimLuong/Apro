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
  const code = 'TC-US-07-' + String(n).padStart(2, '0');
  const row = caseData(code);
  it(code + ' | ' + row.title, () => run(row.refs), n === 7 ? 180000 : 15000);
}

describe('F-03 | US-07 | BR-11, BR-12', () => {
  let app: INestApplication<App>, db: DatabaseService;
  const root = '/employee-assignments',
    header = 'X-Employee-Assignment-Id';
  const all = () => db.roleAssignment.findMany({ orderBy: { id: 'asc' } });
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
    expect(initial).toHaveLength(13);
    base = initial;
    admin = await session('admin');
  }, 30000);

  let extra: string | undefined;
  afterEach(async () => {
    jest.useRealTimers();
    if (!base) return;
    const initial = base;
    await db.$transaction(async (tx) => {
      await tx.roleAssignment.deleteMany({
        where: {
          employeeAssignmentId: {
            in: [
              id.assignment.candidate,
              id.assignment.timed,
              ...(extra ? [extra] : []),
            ],
          },
          id: { notIn: initial.map((g) => g.id) },
        },
      });
      if (extra) await tx.employeeAssignment.delete({ where: { id: extra } });
      for (const g of initial.filter((g) =>
        [id.assignment.revoke, id.assignment.both].includes(
          g.employeeAssignmentId,
        ),
      )) {
        await tx.roleAssignment.updateMany({
          where: { id: g.id, revokedAt: { not: null } },
          data: { revokedAt: g.revokedAt },
        });
      }
    });
    extra = undefined;
    expect(await all()).toEqual(initial);
  });
  afterAll(async () => {
    try {
      if (base)
        await db.authSession.deleteMany({
          where: {
            userId: {
              in: ['admin', 'candidate', 'timed', 'revoke', 'both'].map(
                (k) => id.user[k],
              ),
            },
          },
        });
    } finally {
      await app?.close();
    }
  });
  const endpoint = (a: string) => root + '/' + a + '/role-assignments';
  const role = (systemRoleId: string) => ({
    systemRoleId,
    scopeType: 'GLOBAL',
  });
  type Agent = Awaited<ReturnType<typeof session>>;
  const units = async (u: Agent, a: string, allowed: boolean) => {
    const res = await u
      .get('/organization/units')
      .set(header, a)
      .expect(allowed ? 200 : 403);
    if (allowed) {
      expect(
        (res.body as { data: { id: string }[] }).data.map((v) => v.id).sort(),
      ).toEqual(Object.values(id.unit).sort());
    } else {
      expect(res.body).toHaveProperty('code', 'MISSING_PERMISSION');
      expect(res.body).not.toHaveProperty('data');
    }
  };
  const grant = (key: string) =>
    db.roleAssignment.findUniqueOrThrow({ where: { id: key } });
  tc(1, async ({ A, R }) => {
    const b = await admin
      .post(root + '/concurrent')
      .send({
        userId: id.user.candidate,
        organizationalUnitId: id.unit.B,
        positionId: id.position.lead,
      })
      .expect(201);
    const second: string = (b.body as { data: { id: string } }).data.id;
    extra = second;
    const u = await session('candidate');
    await units(u, A, false);
    const result = await admin.post(endpoint(A)).send(role(R)).expect(201);
    expect(result.body).toHaveProperty('code', 'ROLE_ASSIGNMENT_CREATED');
    expect(
      await grant((result.body as { data: { id: string } }).data.id),
    ).toMatchObject({
      employeeAssignmentId: A,
      systemRoleId: R,
      scopeType: 'GLOBAL',
      revokedAt: null,
    });
    await units(u, A, true);
    await units(u, second, false);
    expect(
      await db.roleAssignment.count({
        where: { employeeAssignmentId: second, systemRoleId: R },
      }),
    ).toBe(0);
  });
  const timed = async ({ A, L }: Ref, moments: number[], allowed: boolean) => {
    expect(await grant(L)).toMatchObject({
      employeeAssignmentId: A,
      validFrom: T,
      validUntil: H,
      revokedAt: null,
    });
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

    const u = await session('timed');
    for (const at of moments) {
      jest.setSystemTime(at);
      await units(u, A, allowed);
    }
  };
  tc(2, (r) => timed(r, [+T, +H - 1], true));
  tc(3, async ({ A, R, L }) => {
    expect(await grant(L)).toMatchObject({
      validFrom: T,
      validUntil: H,
      systemRoleId: R,
    });
    const res = await admin
      .post(endpoint(A))
      .send({
        ...role(R),
        validFrom: '2026-12-19T11:00:00+07:00',
        validUntil: '2026-12-19T13:00:00+07:00',
      })
      .expect(409);
    expect(res.body).toHaveProperty('code', 'ROLE_ASSIGNMENT_OVERLAP');
    expect(await all()).toEqual(base);
  });
  tc(4, async ({ A, R }) => {
    const res = await admin
      .post(endpoint(A))
      .send({
        ...role(R),
        validFrom: T.toISOString(),
        validUntil: T.toISOString(),
      })
      .expect(400);
    expect(res.body).toHaveProperty('code', 'INVALID_ROLE_ASSIGNMENT_RANGE');
    expect(await all()).toEqual(base);
  });
  tc(5, async ({ A, R }) => {
    const u = await session('candidate');
    const res = await u.post(endpoint(A)).send(role(R)).expect(403);
    expect(res.body).toHaveProperty('code', 'MISSING_PERMISSION');
    expect((await admin.get(endpoint(A)).expect(200)).body).toHaveProperty(
      'data',
      [],
    );
    await units(u, A, false);
  });
  tc(6, (r) => timed(r, [+T - 1, +H, +H + 1], false));
  tc(7, async ({ A, L }) => {
    expect((await grant(L)).revokedAt).toBeNull();
    const { stdout } = await promisify(execFile)(
      process.execPath,
      ['tests/roles-f03.mjs'],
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
          F03_L: L,
          F03_ADMIN: id.assignment.admin,
        },
      },
    );
    expect(stdout).toContain('TC-US-07-07 PASS');
    expect((await grant(L)).revokedAt).toBeInstanceOf(Date);
  });
  tc(8, async ({ A, L1, L2 }) => {
    const u = await session('both');
    await units(u, A, true);
    for (const l of [L1, L2]) {
      const res = await admin
        .patch(endpoint(A) + '/' + l + '/revoke')
        .expect(200);
      expect(res.body).toMatchObject({
        code: 'ROLE_ASSIGNMENT_REVOKED',
        data: { id: l },
      });
      expect((await grant(l)).revokedAt).toBeInstanceOf(Date);
      if (l === L1) expect((await grant(L2)).revokedAt).toBeNull();
      await units(u, A, l === L1);
    }
    expect((await grant(L1)).revokedAt).toBeInstanceOf(Date);
  });
});
