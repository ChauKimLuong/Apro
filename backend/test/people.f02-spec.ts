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
import { UsersService } from '../src/users/users.service';
import { UsersRepository } from '../src/users/users.repository';
import { createValidationPipe } from '../src/common/pipes/app-validation.pipe';

type Ref = Record<string, string>;
const { caseData, id } = createRequire(__filename)('./f02-data.cjs') as {
  caseData: (code: string) => { title: string; refs: Ref; at?: Date };
  id: { assignment: Ref; user: Ref; position: Ref; unit: Ref };
};
function tc(n: number, run: (refs: Ref) => Promise<void>) {
  const code = 'TC-US-05-' + String(n).padStart(2, '0');
  const row = caseData(code);
  it(
    code + ' | ' + row.title,
    () => run(row.refs),
    n === 2 || n === 11 ? 180000 : 15000,
  );
}

describe('F-02 | US-05 | BR-10', () => {
  let app: INestApplication<App>, db: DatabaseService;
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

  let second: typeof admin;
  const pos = '/organization/positions';
  const assignments = '/employee-assignments';
  const all = () => db.employeeAssignment.findMany({ orderBy: { id: 'asc' } });
  const jobs = () => db.position.findMany({ orderBy: { id: 'asc' } });
  let base: Awaited<ReturnType<typeof all>>,
    catalog: Awaited<ReturnType<typeof jobs>>;
  const setManager = (a: string, b: string | null, agent = admin) =>
    agent
      .patch(assignments + '/' + a + '/manager')
      .send({ managerAssignmentId: b });
  const create = ({ U, P, J }: Ref) =>
    admin
      .post(assignments + '/primary')
      .send({ userId: U, organizationalUnitId: P, positionId: J });
  const get = async (u: string) =>
    (
      (await admin.get('/employees/' + u).expect(200)).body as {
        data: {
          assignments: Array<{
            id: string;
            position: { id: string; name: string };
            managerAssignmentId: string | null;
          }>;
        };
      }
    ).data.assignments;
  const list = async () =>
    ((await admin.get(pos).expect(200)).body as { data: typeof catalog }).data;
  const byId = (a: string) =>
    db.employeeAssignment.findUniqueOrThrow({ where: { id: a } });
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

    const before = await all();
    catalog = await jobs();
    expect(before).toHaveLength(14);
    expect(catalog).toHaveLength(6);
    expect(before.some((a) => a.userId === id.user.newuser)).toBe(false);
    base = before;
    admin = await session('admin');
    second = await session('admin');
    viewer = await session('userview');
  }, 30000);
  afterEach(async () => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    if (!base) return;
    const current = await all();
    for (const row of current) {
      const old = base.find((a) => a.id === row.id);
      if (!old && row.userId === id.user.newuser) {
        await db.$transaction([
          db.roleAssignment.deleteMany({
            where: { employeeAssignmentId: row.id },
          }),
          db.employeeAssignment.delete({ where: { id: row.id } }),
        ]);
      } else if (old && old.managerAssignmentId !== row.managerAssignmentId) {
        await db.employeeAssignment.update({
          where: { id: row.id },
          data: { managerAssignmentId: old.managerAssignmentId },
        });
      }
    }
    for (const job of await jobs()) {
      const old = catalog.find((j) => j.id === job.id);
      if (!old && job.name.startsWith('QA-'))
        await db.position.delete({ where: { id: job.id } });
      else if (
        old &&
        (old.name !== job.name ||
          old.type !== job.type ||
          old.status !== job.status)
      ) {
        await db.position.update({
          where: { id: job.id },
          data: { name: old.name, type: old.type, status: old.status },
        });
      }
    }
    expect(await all()).toEqual(base);
    expect(await jobs()).toEqual(catalog);
  });
  afterAll(async () => {
    try {
      if (base)
        await db.authSession.deleteMany({
          where: { userId: { in: [id.user.admin, id.user.userview] } },
        });
    } finally {
      await app?.close();
    }
  });
  async function reject(
    call: request.Test,
    status: number,
    code: string,
    field?: string,
  ) {
    const r = await call.expect(status);
    expect(r.body).toMatchObject({
      code,
      ...(field ? { errors: [{ field }] } : {}),
    });
    expect(await all()).toEqual(base);
    expect(await jobs()).toEqual(catalog);
  }
  async function browser(code: string, manager: string) {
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
          F02_PEOPLE_CASE: code,
          F02_MANAGER: manager,
          F02_JOB: id.position.staff,
          F02_UNIT: id.unit.P,
        },
      },
    );
    expect(stdout).toContain(code + ' PASS');
  }
  tc(1, async (refs) => {
    const r = await create(refs).expect(201);
    expect(r.body).toMatchObject({ code: 'PRIMARY_ASSIGNMENT_CREATED' });
    const a = (r.body as { data: { id: string } }).data.id;
    expect((await setManager(a, refs.B).expect(200)).body).toMatchObject({
      code: 'ASSIGNMENT_MANAGER_UPDATED',
    });
    expect(await get(refs.U)).toMatchObject([
      { id: a, position: { id: refs.J }, managerAssignmentId: refs.B },
    ]);
    expect(await byId(a)).toMatchObject({
      userId: refs.U,
      positionId: refs.J,
      organizationalUnitId: refs.P,
      managerAssignmentId: refs.B,
      isPrimary: true,
    });
  });
  tc(2, async ({ B, U, J, P }) => {
    await browser('TC-US-05-02', B);
    expect((await all()).filter((x) => x.userId === U)).toMatchObject([
      {
        positionId: J,
        organizationalUnitId: P,
        managerAssignmentId: B,
        isPrimary: true,
      },
    ]);
  });
  tc(3, async () => {
    const name = 'QA-Trưởng phòng';
    const r = await admin.post(pos).send({ name, type: 'MANAGER' }).expect(201);
    expect(r.body).toMatchObject({ code: 'ORGANIZATION_POSITION_CREATED' });
    const key = (r.body as { data: { id: string } }).data.id;
    expect((await list()).filter((j) => j.name === name)).toEqual([
      {
        id: key,
        name,
        type: 'MANAGER',
        status: 'ACTIVE',
        organizationalUnitId: null,
      },
    ]);
  });
  tc(4, async ({ J, U, A, B }) => {
    const name = 'QA-Chuyên viên';
    expect(
      (
        await admin
          .patch(pos + '/' + J)
          .send({ name })
          .expect(200)
      ).body,
    ).toMatchObject({ code: 'ORGANIZATION_POSITION_UPDATED' });
    expect((await get(U)).find((x) => x.id === A)).toMatchObject({
      position: { id: J, name, type: 'STAFF' },
      managerAssignmentId: B,
    });
    expect(await byId(A)).toMatchObject({
      positionId: J,
      managerAssignmentId: B,
    });
  });
  tc(5, () =>
    reject(
      admin.post(pos).send({ name: '   ', type: 'STAFF' }),
      400,
      'VALIDATION_ERROR',
      'name',
    ),
  );
  tc(6, () =>
    reject(
      admin.post(pos).send({ name: 'QA-SaiLoai', type: 'TEAM' }),
      400,
      'VALIDATION_ERROR',
      'type',
    ),
  );
  tc(7, ({ X }) =>
    reject(
      admin.patch(pos + '/' + X).send({ name: 'QA-Đổi' }),
      404,
      'ORGANIZATION_POSITION_NOT_FOUND',
    ),
  );
  tc(8, ({ J }) =>
    reject(
      admin.patch(pos + '/' + J + '/status').send({ status: 'INACTIVE' }),
      409,
      'ORGANIZATION_POSITION_HAS_ASSIGNMENTS',
    ),
  );
  tc(9, ({ J }) =>
    reject(
      admin.patch(pos + '/' + J).send({ type: 'STAFF' }),
      409,
      'ORGANIZATION_POSITION_HAS_ACTING_ASSIGNMENTS',
    ),
  );
  tc(10, (refs) => reject(create(refs), 400, 'INVALID_EMPLOYEE_ASSIGNMENT'));
  tc(11, async ({ A, C, J }) => {
    const before = await byId(A);
    await browser('TC-US-05-11', C);
    expect(await byId(A)).toEqual({
      ...before,
      positionId: J,
      managerAssignmentId: C,
    });
  });
  tc(12, async ({ A, U }) => {
    expect((await setManager(A, null).expect(200)).body).toMatchObject({
      code: 'ASSIGNMENT_MANAGER_UPDATED',
    });
    expect((await get(U)).find((x) => x.id === A)).toMatchObject({
      managerAssignmentId: null,
      managerUserId: null,
      position: { id: id.position.staff },
    });
  });
  tc(13, ({ A }) =>
    reject(
      admin.patch(assignments + '/' + A + '/manager').send({}),
      400,
      'VALIDATION_ERROR',
      'managerAssignmentId',
    ),
  );
  tc(14, ({ A, B }) => reject(setManager(A, B), 404, 'ASSIGNMENT_NOT_FOUND'));
  tc(15, ({ A, B }) =>
    reject(setManager(A, B), 400, 'INVALID_MANAGER_ASSIGNMENT'),
  );
  tc(16, ({ A, B }) =>
    reject(setManager(A, B), 400, 'INVALID_MANAGER_ASSIGNMENT'),
  );

  for (const n of [17, 18, 19]) {
    tc(n, async ({ A, B }) => {
      const at = caseData('TC-US-05-' + n).at!;
      jest.useFakeTimers({
        now: at,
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
      const row = await byId(n === 19 ? A : B);
      expect((n === 17 ? row.startedAt : row.endedAt)?.getTime()).toBe(
        Date.now(),
      );
      if (n === 17) {
        expect((await setManager(A, B).expect(200)).body).toMatchObject({
          code: 'ASSIGNMENT_MANAGER_UPDATED',
        });
        expect((await byId(A)).managerAssignmentId).toBe(B);
      } else if (n === 18)
        await reject(setManager(A, B), 400, 'INVALID_MANAGER_ASSIGNMENT');
      else await reject(setManager(A, B), 409, 'ASSIGNMENT_NOT_ACTIVE');
    });
  }
  tc(20, ({ A, B }) =>
    reject(setManager(A, B, viewer), 403, 'MISSING_PERMISSION'),
  );
  tc(21, async ({ J }) => {
    const write = jest
      .spyOn(app.get(OrganizationRepository), 'updatePosition')
      .mockRejectedValue(new Error('Unexpected write'));
    await expect(
      app.get(OrganizationService).updatePosition(J, {}),
    ).rejects.toMatchObject({
      response: { statusCode: 400, code: 'EMPTY_ORGANIZATION_POSITION_UPDATE' },
    });
    expect(write).not.toHaveBeenCalled();
  });
  tc(22, async ({ A, B }) => {
    const write = jest
      .spyOn(app.get(UsersRepository), 'updateAssignmentManager')
      .mockResolvedValue({ kind: 'changed' });
    await expect(
      app.get(UsersService).updateAssignmentManager(A, B),
    ).rejects.toMatchObject({
      response: { statusCode: 409, code: 'ASSIGNMENT_CHANGED' },
    });
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(A, B);
  });
  tc(23, ({ A }) => reject(setManager(A, A), 409, 'ASSIGNMENT_SELF_MANAGER'));
  tc(24, async ({ A, B }) => {
    expect(A).not.toBe(B);
    expect((await byId(A)).userId).toBe((await byId(B)).userId);
    await reject(setManager(A, B), 409, 'ASSIGNMENT_SELF_MANAGER');
  });
  tc(25, ({ A, B }) =>
    reject(setManager(B, A), 409, 'ASSIGNMENT_MANAGER_CYCLE'),
  );
  tc(26, ({ A, C }) =>
    reject(setManager(C, A), 409, 'ASSIGNMENT_MANAGER_CYCLE'),
  );
  tc(27, async ({ A, B }) => {
    const responses = await Promise.all([
      setManager(A, B),
      setManager(B, A, second),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    const rows = await all();
    for (const [i, r] of responses.entries()) {
      const won = r.status === 200;
      const code = (r.body as { code: string }).code;
      if (won) expect(code).toBe('ASSIGNMENT_MANAGER_UPDATED');
      else
        expect(['ASSIGNMENT_CHANGED', 'ASSIGNMENT_MANAGER_CYCLE']).toContain(
          code,
        );
      expect(rows.find((a) => a.id === [A, B][i])?.managerAssignmentId).toBe(
        won ? [B, A][i] : null,
      );
    }
  });
  tc(28, async ({ A }) => {
    const pg = new Client({ connectionString: process.env.DATABASE_URL });
    await pg.connect();
    try {
      await pg.query('BEGIN');
      expect(
        (await pg.query('select current_database() as name')).rows,
      ).toEqual([{ name: 'apro_ciood_qa_f02' }]);
      const read =
        'SELECT manager_assignment_id FROM employee_assignments WHERE id=$1';
      const before = await pg.query(read, [A]);
      expect(before.rowCount).toBe(1);
      await pg.query('SAVEPOINT before_self');
      await expect(
        pg.query(
          'UPDATE employee_assignments SET manager_assignment_id=id WHERE id=$1',
          [A],
        ),
      ).rejects.toMatchObject({
        code: '23514',
        constraint: 'ck_assignments_manager_not_self',
      });
      await pg.query('ROLLBACK TO SAVEPOINT before_self');
      expect((await pg.query(read, [A])).rows).toEqual(before.rows);
    } finally {
      await pg.query('ROLLBACK');
      await pg.end();
    }
  });
});
