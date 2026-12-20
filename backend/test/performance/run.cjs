const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process'),
  { randomBytes, randomUUID } = require('node:crypto'),
  { Client } = require('pg');
process.chdir(path.resolve(__dirname, '../..'));
const url = new URL(
  require('node:util').parseEnv(fs.readFileSync('.env', 'utf8')).DATABASE_URL,
);
assert(
  url.hostname === '127.0.0.1' &&
    url.port === '5434' &&
    url.pathname === '/apro',
);
const dbName = 'apro_ciood_qa_k6_' + randomBytes(6).toString('hex');
url.pathname = '/postgres';
const admin = new Client({ connectionString: url.href });
url.pathname = '/' + dbName;
const dir = path.resolve('reports/qa', dbName),
  k6 = process.env.K6_BIN || 'k6';
const output = (cmd, ...args) =>
  execFileSync(cmd, args, { encoding: 'utf8' }).trim();
const version = output(k6, 'version');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'apro-k6-'));
Object.assign(process.env, {
  DATABASE_URL: url.href,
  CIOOD_PRIVATE_DIR: tmp,
  NODE_ENV: 'test',
  SMTP_HOST: '127.0.0.1',
  SMTP_PORT: '1025',
  PASSWORD_RESET_OTP_SECRET: randomBytes(32).toString('hex'),
});
const { setup, email, password } = require('../../prisma/ciood/company.cjs');
const { NestFactory } = require('@nestjs/core'),
  { AppModule } = require('../../dist/app.module.js'),
  { DatabaseService } = require('../../dist/database/database.service.js');
const senders = 'ha yen nhu an vy nam ngan dung khoa tuan'.split(' ');
const reviewers = 'dung minh van lan mai tram huy quan bao khoa'.split(' ');
async function seed({ db, ids, identify, call }) {
  assert.equal(
    (await db.$queryRawUnsafe('select current_database() as name'))[0].name,
    dbName,
  );
  await setup(db);
  await identify();
  const root = await db.organizationalUnit.findFirstOrThrow({
    where: { type: 'COMPANY' },
  });
  const workload = [];
  for (const [i, actor] of reviewers.entries()) {
    const { data: f } = await call('an', 'POST', '/form-templates', {
      code: 'K6_' + i,
      name: 'Đề nghị mua thiết bị ' + i,
      targetOrganizationalUnitId: root.id,
      fields: [
        { key: 'ten', label: 'Thiết bị', type: 'TEXT', isRequired: true },
        { key: 'sl', label: 'Số lượng', type: 'NUMBER', isRequired: true },
      ],
    });
    await call('an', 'POST', '/form-templates/drafts/' + f.id + '/publish', {
      expectedVersion: f.version,
    });
    const body = { formTemplateId: f.id, templateVersion: f.version };
    const { data: w } = await call('an', 'POST', '/workflows', body);
    const base = '/workflows/' + w.id;
    await call('an', 'POST', base + '/steps', {
      name: 'Duyệt đề nghị',
      mode: 'ALL',
      approverRules: [{ type: 'ASSIGNMENT', assignmentId: ids[actor] }],
    });
    await call('an', 'PATCH', base + '/activate');
    workload.push({
      body,
      reader: 'phuc van lan mai tram huy quan bao minh linh'.split(' ')[i],
      sender: senders[i],
      actor,
    });
  }
  const submit = (k, b) =>
    call(k, 'POST', '/requests/submit', {
      ...b,
      requestId: randomUUID(),
      values: { ten: 'Màn hình', sl: 2 },
    });
  for (const x of workload) {
    await submit(x.reader, x.body);
    await submit(x.sender, x.body);
  }
  for (let j = 1; j < 50; j++) {
    for (const role of ['reader', 'sender'])
      await Promise.all(workload.map((x) => submit(x[role], x.body)));
    if (j % 10 === 9) console.log('Prepared', 20 * (j + 1));
  }
  for (const x of workload) {
    x.tasks = await db.approvalTask.findMany({
      where: { status: 'PENDING', assigneeAssignmentId: ids[x.actor] },
      select: { id: true, requestId: true },
    });
    assert.equal(x.tasks.length, 100, x.actor);
    assert.equal(
      (await call(x.reader, 'GET', '/requests/submitted')).data.length,
      50,
    );
  }
  return { workload, ids };
}
async function main() {
  fs.mkdirSync(dir, { recursive: true });
  console.log(dir);
  let app,
    created = false,
    data;
  try {
    await admin.connect();
    await admin.query('CREATE DATABASE "' + dbName + '" TEMPLATE template0');
    created = true;
    execFileSync(
      process.execPath,
      ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
      { stdio: 'pipe' },
    );
    await require('../../prisma/ciood/runtime.cjs')(async (ctx) => {
      data = await seed(ctx);
    });
    app = await NestFactory.create(AppModule, { logger: ['error'] });
    app.use(require('cookie-parser')());
    app.useGlobalPipes(
      require('../../dist/common/pipes/app-validation.pipe.js').createValidationPipe(),
    );
    await app.listen(0, '127.0.0.1');
    const host = await app.getUrl(),
      db = app.get(DatabaseService);
    const auth = {};
    for (const k of new Set(
      data.workload.flatMap((x) => [x.reader, x.actor, x.sender]),
    )) {
      const res = await fetch(host + '/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: email(k), password: password(k) }),
      });
      assert.equal(res.status, 200);
      auth[k] = {
        Cookie: res.headers.getSetCookie()[0].split(';')[0],
        'Content-Type': 'application/json',
        'X-Employee-Assignment-Id': data.ids[k],
      };
    }
    const save = (n, obj) =>
      fs.writeFileSync(
        path.join(dir, n + '.json'),
        JSON.stringify(obj, null, 2),
      );
    const config = path.join(tmp, 'input.json');
    fs.writeFileSync(
      config,
      JSON.stringify({ host, auth, workload: data.workload }),
      { mode: 0o600 },
    );
    const before = await db.request.count();
    assert.equal(before, 1000);
    save('environment', {
      dbName,
      before,
      version,
      node: process.version,
      postgres: (await admin.query('show server_version')).rows[0]
        .server_version,
      platform: os.version(),
      cpu: os.cpus()[0].model,
      threads: os.cpus().length,
      ramGB: os.totalmem() / 2 ** 30,
      sha: output('git', 'rev-parse', 'HEAD'),
      start: new Date(),
      templates: 10,
      users: 20,
    });
    console.log('Running k6', new Date());
    const code = await new Promise((resolve, reject) => {
      const child = spawn(
        k6,
        [
          'run',
          '--quiet',
          '--no-usage-report',
          '--address=',
          '--out',
          'json=' + path.join(dir, 'samples.json'),
          '--summary-export',
          path.join(dir, 'summary.json'),
          '-e',
          'INPUT=' + config,
          path.resolve(__dirname, 'apro.js'),
        ],
        {
          stdio: 'inherit',
          env: {
            ...process.env,
            DATABASE_URL: '',
            PASSWORD_RESET_OTP_SECRET: '',
          },
        },
      );
      child.on('error', reject);
      child.on('exit', resolve);
    });
    const after = await db.request.count(),
      approved = await db.request.count({ where: { status: 'APPROVED' } }),
      pending = await db.request.count({ where: { status: 'PENDING' } });
    save('validation', { end: new Date(), code, after, approved, pending });
    console.log({ code, after, approved, pending });
    assert.equal(code, 0);
  } finally {
    if (app) await app.close();
    if (created)
      await admin.query('DROP DATABASE "' + dbName + '" WITH (FORCE)');
    await admin.end();
    for (const f of ['input.json', 'seed.key'])
      fs.rmSync(path.join(tmp, f), { force: true });
    fs.rmdirSync(tmp);
  }
}
main().catch((e) => {
  console.error(e.stack.slice(0, 850));
  process.exitCode = 1;
});
