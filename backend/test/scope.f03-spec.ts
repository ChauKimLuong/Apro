import { AuthorizationRepository } from '../src/authorization/authorization.repository';
import { writeFileSync } from 'node:fs';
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
const { caseData, id } = createRequire(__filename)('./f03-data.cjs') as {
  caseData: (code: string) => { title: string; refs: Ref; at?: Date };
  id: { assignment: Ref; user: Ref; position: Ref; unit: Ref };
};
function tc(n: number, run: (refs: Ref) => Promise<void>) {
  const code = 'TC-US-08-' + String(n).padStart(2, '0');
  const row = caseData(code);
  it(code + ' | ' + row.title, () => run(row.refs), n === 1 ? 180000 : 15000);
}

describe('F-03 | US-08 | BR-12', () => {
  let app: INestApplication<App>, db: DatabaseService;
  const header = 'X-Employee-Assignment-Id';
  async function session(k: string) {
    const a = request.agent(app.getHttpServer());
    await a
      .post('/auth/login')
      .send({
        email: 'qa.f03.' + k + '@example.com',
        password: process.env['F03_' + k.toUpperCase() + '_PASSWORD'],
      })
      .expect(200);
    return a;
  }
  let manager: Awaited<ReturnType<typeof session>>,
    ownerA: typeof manager,
    ownerB: typeof manager;
  let auth: AuthorizationRepository;
  let ready = false;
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

    auth = app.get(AuthorizationRepository);
    ready = true;
    manager = await session('manager');
    ownerA = await session('ownera');
    ownerB = await session('ownerb');
  }, 30000);
  const observations: Record<string, unknown> = {};
  afterAll(async () => {
    try {
      if (ready)
        await db.authSession.deleteMany({
          where: {
            userId: { in: [id.user.manager, id.user.ownera, id.user.ownerb] },
          },
        });
      if (process.env.F03_EVIDENCE)
        writeFileSync(
          resolve(process.env.F03_EVIDENCE, 'scope-http.json'),
          JSON.stringify(observations, null, 2),
        );
    } finally {
      await app?.close();
    }
  });
  const detail = (x: string) => '/requests/' + x + '/detail';
  const m = id.assignment.manager;
  const snapshot = async (y: string) => ({
    record: await db.request.findUniqueOrThrow({
      where: { id: y },
      include: {
        attachments: true,
        submissions: true,
        stepRuns: { include: { tasks: true } },
      },
    }),
    grants: await db.roleAssignment.findMany({ orderBy: { id: 'asc' } }),
  });
  function denied(label: string, r: request.Response, allowed = [403, 404]) {
    observations[label] = {
      status: r.status,
      code: (r.body as { code?: string }).code,
    };
    expect(allowed).toContain(r.status);
    expect(r.headers['content-type']).toMatch(/application\/json/);
    expect(
      Object.keys(r.body as Record<string, unknown>).every((k) =>
        [
          'statusCode',
          'error',
          'code',
          'message',
          'timestamp',
          'path',
        ].includes(k),
      ),
    ).toBe(true);
    expect(r.text).not.toMatch(
      /F03 hồ sơ|Người gửi B|f03-y\.txt|ho so Y|storagePath|checksum|formData|requesterAssignmentId/i,
    );
  }
  tc(1, async ({ X, task }) => {
    const source = await db.request.findUniqueOrThrow({
      where: { id: X },
      include: {
        requester: { include: { user: true } },
        stepRuns: { include: { step: true, tasks: true } },
      },
    });
    const run = source.stepRuns[0];
    expect(run.status).toBe('RUNNING');
    expect(run.tasks[0]).toMatchObject({
      id: task,
      assigneeAssignmentId: m,
      status: 'PENDING',
    });
    const expected = {
      task,
      code: 'YC-' + X.slice(0, 8).toUpperCase(),
      owner: source.requester.user.fullName,
      value: (source.formData as { values: { noi_dung: string } }).values
        .noi_dung,
      step: run.step.name,
    };
    const r = await manager
      .get('/approval-tasks/' + task)
      .set(header, m)
      .expect(200);
    expect(r.body).toMatchObject({
      request: { id: X },
      step: { name: expected.step, status: 'RUNNING' },
      task: { status: 'PENDING' },
    });
    const { stdout } = await promisify(execFile)(
      process.execPath,
      ['tests/scope-f03.mjs'],
      {
        cwd: resolve(__dirname, '../../frontend'),
        timeout: 150000,
        env: {
          ...process.env,
          NODE_ENV: 'development',
          NEXT_TELEMETRY_DISABLED: '1',
          APRO_ENV: 'qa',
          APRO_API_URL: await app.getUrl(),
          F03_EXPECT: JSON.stringify(expected),
        },
      },
    );
    expect(stdout).toContain('TC-US-08-01 PASS');
    observations.assigned = {
      status: r.status,
      code: expected.code,
      step: expected.step,
    };
  });
  tc(2, async ({ A, A1, B }) => {
    const checks = [];
    for (const unit of [A, A1, B])
      checks.push(
        await auth.hasPermissionForUnit(
          id.user.manager,
          m,
          'REQUEST_APPROVE',
          unit,
        ),
      );
    observations.scope = checks;
    expect(checks).toEqual([true, true, false]);
  });
  tc(3, async ({ Z, assigned, other }) => {
    const source = await snapshot(Z);
    expect(source.record.requesterAssignmentId).toBe(id.assignment.ownera);
    expect(source.record.stepRuns[0].tasks).toMatchObject([
      {
        id: other,
        assigneeAssignmentId: id.assignment.peer,
        status: 'PENDING',
      },
    ]);
    expect(
      await auth.hasPermissionForUnit(
        id.user.manager,
        m,
        'REQUEST_VIEW',
        id.unit.A,
      ),
    ).toBe(true);
    const owner = await ownerA
      .get(detail(Z))
      .set(header, id.assignment.ownera)
      .expect(200);
    expect(owner.body).toHaveProperty('request.id', Z);
    const ownTask = await manager
      .get('/approval-tasks/' + assigned)
      .set(header, m)
      .expect(200);
    expect(ownTask.body).toHaveProperty('task.id', assigned);
    const r = await manager.get(detail(Z)).set(header, m);
    const otherTask = await manager
      .get('/approval-tasks/' + other)
      .set(header, m);
    denied('unassignedDetail', r);
    denied('unassignedTask', otherTask);
    for (const response of [r, otherTask]) {
      expect(response.text).not.toMatch(
        /Người gửi A|Duyệt F03 Z|Đề nghị F03 Z/i,
      );
    }
    expect(await snapshot(Z)).toEqual(source);
    observations.sameUnit = {
      owner: owner.status,
      assignedTask: ownTask.status,
      unchanged: true,
    };
  });
  tc(4, async ({ Y }) => {
    const before = await snapshot(Y);
    await ownerB.get(detail(Y)).set(header, id.assignment.ownerb).expect(200);
    for (const path of ['detail', 'progress'])
      denied(
        'otherUnit-' + path,
        await manager.get('/requests/' + Y + '/' + path).set(header, m),
      );
    expect(await snapshot(Y)).toEqual(before);
  });
  tc(5, async ({ Y, B }) => {
    const before = await snapshot(Y);
    expect(before.record.requesterAssignmentId).toBe(B);
    denied('foreignAssignment', await ownerA.get(detail(Y)).set(header, B));
    expect(await snapshot(Y)).toEqual(before);
  });
  tc(6, async ({ X }) => {
    await ownerA.get(detail(X)).set(header, id.assignment.ownera).expect(200);
    for (const k of ['missing', 'invalid']) {
      const query = ownerA.get(detail(X));
      if (k === 'invalid') query.set(header, 'abc');
      const r = await query;
      denied(k, r, [400]);
      expect(r.body).toHaveProperty('code', 'ASSIGNMENT_CONTEXT_REQUIRED');
    }
  });
  tc(7, async ({ Y, F }) => {
    const before = await snapshot(Y);
    const file = '/requests/' + Y + '/attachments/' + F;
    const submitted = '/requests/' + Y + '/submissions/1/attachments/' + F;
    const own = await ownerB
      .get(submitted)
      .set(header, id.assignment.ownerb)
      .expect(200);
    expect(own.text ?? Buffer.from(own.body).toString()).toContain('ho so Y');
    observations.ownerDownload = own.status;
    for (const path of [file, submitted]) {
      const r = await manager.get(path).set(header, m);
      denied(path === file ? 'attachment' : 'submittedAttachment', r);
      expect(r.headers['content-disposition']).toBeUndefined();
      expect(r.headers.location).toBeUndefined();
    }
    expect(await snapshot(Y)).toEqual(before);
  });
});
