const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  { execFileSync, spawnSync } = require('node:child_process'),
  { randomBytes } = require('node:crypto'),
  { Client } = require('pg'),
  assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
process.chdir(root);
const feature = process.argv[2],
  coverage = process.argv.includes('--coverage');
assert(/^(0[4-9]|1[0-4]|all)$/.test(feature));
const start = new Date(),
  dir = path.resolve(
    'reports',
    'qa',
    start.toISOString().replace(/[:.]/g, '-') +
      '-' +
      feature +
      (coverage ? '-coverage' : ''),
  );
const database =
  'apro_ciood_qa_' + feature + '_' + randomBytes(6).toString('hex');
const web = process.argv.includes('--web-regressions');
const url = new URL(
  process.env.APRO_QA_DATABASE_URL ??
    require('node:util').parseEnv(fs.readFileSync('.env', 'utf8')).DATABASE_URL,
);
assert(
  url.hostname === '127.0.0.1' &&
    url.port === '5434' &&
    (url.pathname === '/apro' ||
      (web && url.pathname === '/apro_ciood_chuong5')) &&
    url.search === '?schema=public',
);
url.pathname = '/postgres';
const admin = new Client({ connectionString: url.href });
url.pathname = '/' + database;
const priv = fs.mkdtempSync(path.join(os.tmpdir(), 'apro-qa-'));
Object.assign(process.env, {
  DATABASE_URL: url.href,
  CIOOD_PRIVATE_DIR: priv,
  NODE_ENV: 'test',
  GEMINI_API_KEY: '',
  QA_DIR: dir,
  QA_FEATURE: feature,
  QA_KPI04: feature === '10' && process.argv.includes('--kpi04') ? '1' : '0',
  QA_KPI02: feature === '09' && process.argv.includes('--kpi02') ? '1' : '0',
  QA_SLA: feature === '12' && process.argv.includes('--sla') ? '1' : '0',
  QA_INTEGRITY:
    feature === '10' && process.argv.includes('--integrity') ? '1' : '0',
  QA_DB: database,
  SMTP_HOST: '127.0.0.1',
  SMTP_PORT: '1025',
  PASSWORD_RESET_OTP_SECRET: randomBytes(32).toString('hex'),
});
const args = { stdio: 'inherit', env: process.env };
async function main() {
  fs.mkdirSync(dir, { recursive: true });
  console.log(dir, database);
  await admin.connect();
  let created = false;
  try {
    await admin.query('CREATE DATABASE "' + database + '" TEMPLATE template0');
    created = true;
    execFileSync(
      process.execPath,
      ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
      { ...args, stdio: 'pipe' },
    );
    execFileSync(
      process.execPath,
      ['test/qa/seed.cjs', ...(web ? ['--web-regressions'] : [])],
      args,
    );
    if (web) return;
    const config = {
      ...require('../jest-e2e.json'),
      rootDir: root,
      testRegex: 'matrix.spec.cjs$',
      moduleFileExtensions: ['js', 'json', 'ts', 'cjs'],
      testTimeout: process.env.QA_SLA === '1' ? 390000 : 150000,
      collectCoverage: coverage,
      coverageProvider: 'babel',
      coverageDirectory: path.join(dir, 'coverage'),
      collectCoverageFrom: [
        'src/{authorization,form-templates,workflows,workflow-execution,requests}/**/*.ts',
        '!**/*.spec.ts',
        '!**/*.d.ts',
      ],
      coverageReporters: [
        'text-summary',
        'html',
        'json',
        'json-summary',
        'lcovonly',
      ],
    };
    const out = spawnSync(
      process.execPath,
      [
        '--experimental-vm-modules',
        require.resolve('jest/bin/jest'),
        '--config',
        JSON.stringify(config),
        '--runInBand',
        '--verbose',
        '--json',
        '--outputFile',
        path.join(priv, 'jest.json'),
        '--runTestsByPath',
        'test/qa/matrix.spec.cjs',
      ],
      args,
    );
    if (out.error) throw out.error;
    const raw = JSON.parse(fs.readFileSync(path.join(priv, 'jest.json')));
    const tests = raw.testResults.flatMap((s) =>
      s.assertionResults.map((t) => ({
        id: t.title.split(' ')[0],
        title: t.title,
        status: t.status,
        ms: t.duration,
      })),
    );
    const record = {
      start: start.toISOString(),
      end: new Date().toISOString(),
      database,
      feature,
      coverage,
      revision: execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
        encoding: 'utf8',
      }).trim(),
      tests,
    };
    fs.writeFileSync(
      path.join(dir, 'execution.json'),
      JSON.stringify(record, null, 2),
    );
    if (process.env.QA_KPI04 === '1')
      require('./kpi04.cjs').report(dir, record);
    else require('./render.cjs')(dir);
    process.exitCode = out.status ?? 1;
  } finally {
    if (
      created &&
      /^apro_ciood_qa_(all|0[4-9]|1[0-4])_[0-9a-f]{12}$/.test(database)
    )
      await admin.query('DROP DATABASE "' + database + '" WITH (FORCE)');
    await admin.end();
    for (const name of ['jest.json', 'seed.key'])
      if (fs.existsSync(path.join(priv, name)))
        fs.unlinkSync(path.join(priv, name));
    fs.rmdirSync(priv);
  }
}
main().catch((e) => {
  console.error(e.message.replace(/postgres(?:ql)?:\/\/\S+/g, '[DB]'));
  process.exitCode = 1;
});
