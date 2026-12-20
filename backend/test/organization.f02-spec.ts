import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import { Client } from 'pg';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/database/database.service';
import { OrganizationService } from '../src/organization/organization.service';
import { OrganizationRepository } from '../src/organization/organization.repository';
import { createValidationPipe } from '../src/common/pipes/app-validation.pipe';

type Ref = Record<string, string>;
type Unit = {
  id: string;
  name: string;
  type: 'TEAM' | 'DEPARTMENT' | 'DIVISION' | 'COMPANY';
  parentId: string | null;
  status: 'ACTIVE' | 'INACTIVE';
};
type NodeRow = Unit & { children: NodeRow[] };
const { caseData, id } = createRequire(__filename)('./f02-data.cjs') as {
  caseData: (code: string) => { title: string; refs: Ref };
  id: { assignment: Ref; user: Ref };
};
function tc(n: number, run: (refs: Ref) => Promise<void>) {
  const code = 'TC-US-04-' + String(n).padStart(2, '0');
  const row = caseData(code);
  it(code + ' | ' + row.title, () => run(row.refs), n === 2 ? 180000 : 15000);
}

describe('F-02 | US-04 | BR-10', () => {
  let app: INestApplication<App>, db: DatabaseService;
  const path = '/organization/units';
  async function session(key: string) {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post('/auth/login')
      .send({
        email: 'qa.f02.' + key + '@example.com',
        password: process.env['F02_' + key.toUpperCase() + '_PASSWORD'],
      })
      .expect(200);
    agent.set('X-Employee-Assignment-Id', id.assignment[key]);
    return agent;
  }
  let admin: Awaited<ReturnType<typeof session>>, viewer: typeof admin;
  const snapshot = () =>
    db.organizationalUnit.findMany({ orderBy: { id: 'asc' } });
  let original: Awaited<ReturnType<typeof snapshot>>;
  const list = async () =>
    ((await admin.get(path).expect(200)).body as { data: Unit[] }).data;
  const chart = async () =>
    (
      (await admin.get('/organization/chart').expect(200)).body as {
        data: NodeRow[];
      }
    ).data;
  const patch = (key: string, data: Record<string, unknown>) =>
    admin.patch(path + '/' + key).send(data);
  const status = (key: string, value = 'INACTIVE') =>
    admin.patch(path + '/' + key + '/status').send({ status: value });
  const unit = (key: string) =>
    db.organizationalUnit.findUniqueOrThrow({ where: { id: key } });
  const members = (key: string) =>
    db.employeeAssignment.findMany({
      where: { organizationalUnitId: key },
      orderBy: { id: 'asc' },
    });
  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = mod.createNestApplication<INestApplication<App>>();
    app.use(cookieParser());
    app.useGlobalPipes(createValidationPipe());
    await app.listen(0, '127.0.0.1');
    db = app.get(DatabaseService);
    const [target] = await db.$queryRaw<
      { name: string }[]
    >`SELECT current_database() AS name`;
    expect(target.name).toBe('apro_ciood_qa_f02');
    expect(await db.authSession.count()).toBe(0);
    const baseline = await snapshot();
    expect(baseline).toHaveLength(12);
    expect(baseline.some((u) => u.name.startsWith('QA-'))).toBe(false);
    original = baseline;
    admin = await session('admin');
    viewer = await session('orgview');
  }, 30000);
  afterEach(async () => {
    jest.restoreAllMocks();
    if (!original) return;
    const current = await snapshot();
    for (const u of original) {
      const now = current.find((v) => v.id === u.id);
      if (now && JSON.stringify(now) !== JSON.stringify(u)) {
        const { id, ...data } = u;
        await db.organizationalUnit.update({ where: { id }, data });
      }
    }
    const extra = current.filter(
      (u) => !original.some((b) => b.id === u.id) && u.name.startsWith('QA-'),
    );
    for (const u of extra)
      await db.organizationalUnit.delete({ where: { id: u.id } });
    expect(await snapshot()).toEqual(original);
  });
  afterAll(async () => {
    try {
      if (original)
        await db.authSession.deleteMany({
          where: { userId: { in: [id.user.admin, id.user.orgview] } },
        });
    } finally {
      await app?.close();
    }
  });
  tc(1, async ({ P, C }) => {
    const r = await admin
      .post(path)
      .send({ name: 'QA-N1', type: 'TEAM', parentId: P })
      .expect(201);
    expect(r.body).toMatchObject({ code: 'ORGANIZATION_UNIT_CREATED' });
    const created = (r.body as { data: Unit }).data;
    const units = await list();
    expect(units).toHaveLength(original.length + 1);
    expect(units.filter((u) => u.name === 'QA-N1')).toEqual([
      {
        id: created.id,
        name: 'QA-N1',
        type: 'TEAM',
        parentId: P,
        status: 'ACTIVE',
      },
    ]);
    expect(units.find((u) => u.id === P)?.parentId).toBe(C);
  });
  tc(2, async ({ P }) => {
    const { stdout } = await promisify(execFile)(
      process.execPath,
      ['tests/organization-f02.mjs'],
      {
        cwd: resolve(__dirname, '../../frontend'),
        timeout: 150000,
        env: {
          ...process.env,
          NODE_ENV: 'development',
          NEXT_TELEMETRY_DISABLED: '1',
          APRO_ENV: 'qa',
          APRO_API_URL: await app.getUrl(),
          F02_PARENT: P,
        },
      },
    );
    expect(stdout).toContain('TC-US-04-02 PASS');
    expect((await snapshot()).filter((x) => x.name === 'QA-N2')).toMatchObject([
      { parentId: P, type: 'TEAM' },
    ]);
  });
  tc(3, async ({ P, Q, N }) => {
    expect((await unit(N)).parentId).toBe(P);
    const before = await members(N);
    const r = await patch(N, { parentId: Q }).expect(200);
    expect(r.body).toMatchObject({ code: 'ORGANIZATION_UNIT_UPDATED' });
    expect((await unit(N)).parentId).toBe(Q);
    expect(await members(N)).toEqual(before);
    function flatten(nodes: NodeRow[]): NodeRow[] {
      return nodes.flatMap((x) => [x, ...flatten(x.children)]);
    }
    const nodes = flatten(await chart());
    expect(
      nodes.filter((x) => x.children.some((u) => u.id === N)).map((x) => x.id),
    ).toEqual([Q]);
    expect(nodes.filter((x) => x.id === N)).toHaveLength(1);
  });
  tc(4, async ({ N, P }) => {
    const prev = await unit(N);
    await patch(N, { name: '  QA-Mới  ' }).expect(200);
    expect((await list()).find((u) => u.id === N)).toEqual({
      ...prev,
      name: 'QA-Mới',
      parentId: P,
    });
  });
  tc(5, async ({ P, K, N }) => {
    await patch(P, { parentId: null }).expect(200);
    const tree = await chart();
    const root = tree.find((u) => u.id === P);
    expect(root?.parentId).toBeNull();
    expect(root?.children.map((x) => x.id)).toContain(N);
    const branch = tree.flatMap((u) => u.children).find((x) => x.id === K);
    expect(branch).toBeDefined();
    expect(branch?.children.map((x) => x.id)).not.toContain(P);
  });
  const fakeUnit = (
    id: string,
    parentId: string | null,
    type: Unit['type'],
  ) => ({
    id,
    parentId,
    type,
    name: id,
    status: 'ACTIVE' as const,
    assignments: [],
  });
  tc(6, async ({ N, P, C }) => {
    jest
      .spyOn(app.get(OrganizationRepository), 'listChartUnits')
      .mockResolvedValue([
        fakeUnit(N, P, 'TEAM'),
        fakeUnit(P, C, 'DEPARTMENT'),
        fakeUnit(C, null, 'COMPANY'),
      ]);
    const { data } = await app.get(OrganizationService).getChart();
    expect(data).toMatchObject([
      { id: C, children: [{ id: P, children: [{ id: N, children: [] }] }] },
    ]);
  });
  tc(7, async ({ A, B }) => {
    const user = {
      id: id.user.worker,
      fullName: 'Trần Minh Hạ',
      employeeCode: 'QA',
    };
    const assignments = [
      {
        id: A,
        user,
        isPrimary: true,
        type: 'OFFICIAL' as const,
        position: { name: 'A', type: 'STAFF' as const },
      },
      {
        id: B,
        user,
        isPrimary: false,
        type: 'CONCURRENT' as const,
        position: { name: 'B', type: 'LEADER' as const },
      },
    ];
    jest
      .spyOn(app.get(OrganizationRepository), 'listChartUnits')
      .mockResolvedValue([
        { ...fakeUnit('P', null, 'DEPARTMENT'), assignments },
      ]);
    const { data } = await app.get(OrganizationService).getChart();
    expect(data[0].members).toEqual([
      {
        employeeId: user.id,
        employeeCode: user.employeeCode,
        fullName: user.fullName,
        assignments: assignments.map((x) => ({
          id: x.id,
          type: x.type,
          isPrimary: x.isPrimary,
          position: x.position,
        })),
      },
    ]);
  });
  async function rejected(
    call: request.Test,
    expected: number,
    code: string,
    field?: string,
  ) {
    const r = await call.expect(expected);
    expect(r.body).toMatchObject({
      code,
      ...(field ? { errors: [{ field }] } : {}),
    });
    expect(await snapshot()).toEqual(original);
  }
  const add = (name: string, parentId: string, type = 'TEAM') =>
    admin.post(path).send({ name, type, parentId });
  tc(8, ({ P }) => rejected(add('   ', P), 400, 'VALIDATION_ERROR', 'name'));
  tc(9, () =>
    rejected(add('QA-N3', 'abc'), 400, 'VALIDATION_ERROR', 'parentId'),
  );
  tc(10, ({ X }) => rejected(add('QA-N4', X), 400, 'INVALID_PARENT_UNIT'));
  tc(11, ({ P }) => rejected(add('QA-N5', P), 400, 'INVALID_PARENT_UNIT'));
  tc(12, ({ P }) =>
    rejected(
      add('QA-P2', P, 'DEPARTMENT'),
      409,
      'ORGANIZATION_UNIT_TYPE_CONFLICT',
    ),
  );
  tc(13, ({ P }) =>
    rejected(
      patch(P, { type: 'TEAM' }),
      409,
      'ORGANIZATION_UNIT_TYPE_CONFLICT',
    ),
  );
  tc(14, ({ P }) =>
    rejected(
      viewer.post(path).send({ name: 'QA-N6', type: 'TEAM', parentId: P }),
      403,
      'MISSING_PERMISSION',
    ),
  );
  tc(15, async () => {
    await viewer.get(path).expect(200);
    const r = await viewer.get('/organization/chart').expect(403);
    expect(r.body).toMatchObject({ code: 'MISSING_PERMISSION' });
    expect(r.body).not.toHaveProperty('data');
    expect(r.text).not.toContain('employeeId');
  });
  tc(16, async ({ N, P }) => {
    for (const value of ['INACTIVE', 'ACTIVE']) {
      const r = await status(N, value).expect(200);
      expect(r.body).toMatchObject({
        code: 'ORGANIZATION_UNIT_STATUS_UPDATED',
      });
      expect(await unit(N)).toMatchObject({ parentId: P, status: value });
    }
  });
  tc(17, ({ P }) =>
    rejected(status(P), 409, 'ORGANIZATION_UNIT_HAS_ACTIVE_CHILDREN'),
  );
  tc(18, async ({ N }) => {
    const before = await members(N);
    expect(before.some((a) => a.endedAt === null)).toBe(true);
    await rejected(status(N), 409, 'ORGANIZATION_UNIT_HAS_ASSIGNMENTS');
    expect(await members(N)).toEqual(before);
  });
  tc(19, ({ N }) =>
    rejected(status(N, 'ACTIVE'), 409, 'ORGANIZATION_UNIT_PARENT_INACTIVE'),
  );
  tc(20, ({ P }) =>
    rejected(patch(P, { parentId: P }), 409, 'ORGANIZATION_UNIT_CYCLE'),
  );
  tc(21, ({ P, N }) =>
    rejected(patch(P, { parentId: N }), 409, 'ORGANIZATION_UNIT_CYCLE'),
  );
  tc(22, async ({ K, N }) => {
    const before = await chart();
    await rejected(
      patch(K, { parentId: N, name: 'QA-Thay' }),
      409,
      'ORGANIZATION_UNIT_CYCLE',
    );
    expect(await chart()).toEqual(before);
  });
  tc(23, async ({ P, C }) => {
    expect(P.toUpperCase()).not.toBe(P);
    await rejected(
      patch(P, { parentId: P.toUpperCase() }),
      409,
      'ORGANIZATION_UNIT_CYCLE',
    );
    expect((await list()).find((u) => u.id === P)?.parentId).toBe(C);
  });
  tc(24, async ({ P }) => {
    const pg = new Client({ connectionString: process.env.DATABASE_URL });
    await pg.connect();
    try {
      await pg.query('BEGIN');
      expect(
        (await pg.query('select current_database() as name')).rows,
      ).toEqual([{ name: 'apro_ciood_qa_f02' }]);
      const read = 'SELECT parent_id FROM organizational_units WHERE id=$1';
      const before = await pg.query(read, [P]);
      expect(before.rowCount).toBe(1);
      await pg.query('SAVEPOINT before_self');
      await expect(
        pg.query('UPDATE organizational_units SET parent_id=id WHERE id=$1', [
          P,
        ]),
      ).rejects.toMatchObject({
        code: '23514',
        constraint: 'ck_units_parent_not_self',
      });
      await pg.query('ROLLBACK TO SAVEPOINT before_self');
      expect((await pg.query(read, [P])).rows).toEqual(before.rows);
    } finally {
      await pg.query('ROLLBACK');
      await pg.end();
    }
  });
});
