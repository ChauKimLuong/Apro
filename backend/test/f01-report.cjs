const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync, execFileSync } = require('node:child_process');
const { database } = require('./f01-env.cjs');
const root = path.resolve(__dirname, '..');
const coverage = process.argv.includes('--coverage');
const specs = [
  'src/auth/auth-session-expiry.spec.ts',
  ...[
    'accounts.us01-spec',
    'auth-login.e2e-spec',
    'auth.f01-db-spec',
    'session.f01-db-spec',
    'logout.f01-ui-spec',
    'credentials.us03-spec',
  ].map((n) => 'test/' + n + '.ts'),
];
const start = new Date();
const dir = path.join(
  root,
  'reports',
  'f01',
  start.toISOString().replace(/[:.]/g, '-'),
);
for (const sub of ['screenshots', 'traces'])
  fs.mkdirSync(path.join(dir, sub), { recursive: true });
console.log('F-01 • ' + database + ' • ' + dir);
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'apro-jest-'));
const file = path.join(temp, 'jest.json');
let revision = 'unknown';
try {
  revision = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
    cwd: root,
    encoding: 'utf8',
  }).trim();
} catch {}
try {
  const run = spawnSync(
    process.execPath,
    [
      '--experimental-vm-modules',
      require.resolve('jest/bin/jest'),
      '--config',
      JSON.stringify({
        ...require('./jest-f01.cjs'),
        rootDir: root,
        ...(coverage && {
          collectCoverage: true,
          coverageProvider: 'babel',
          coverageDirectory: path.join(dir, 'coverage'),
          collectCoverageFrom: [
            'src/{auth,users,mail}/**/*.ts',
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
        }),
        setupFiles: ['<rootDir>/test/f01-env.cjs'],
        testRegex: 'spec\\.ts$',
      }),
      '--runInBand',
      '--verbose',
      '--json',
      '--outputFile',
      file,
      '--runTestsByPath',
      ...specs,
    ],
    {
      cwd: root,
      stdio: 'inherit',
      env: { ...process.env, APRO_F01_REPORT: dir, F01_UI_CASE: '' },
    },
  );
  if (run.error) throw run.error;
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const checks = raw.testResults.flatMap((s) =>
    s.assertionResults.map((a) => ({
      fixture: /^(?:Dữ liệu qa\.)(\w+) \| [A-Z]+$/.exec(a.title)?.[1],
      id: a.title.match(/TC-US-\d\d-\d\d/)?.[0],
      status: a.status,
      ms: a.duration,
      source: path.relative(root, s.name).split(path.sep).join('/'),
    })),
  );
  const fixtures = checks.filter(
    (t) => t.source === 'test/auth.f01-db-spec.ts' && t.fixture,
  );
  const tests = checks.filter((t) => !fixtures.includes(t));
  const record = {
    start: start.toISOString(),
    end: new Date().toISOString(),
    database,
    revision,
    node: process.version,
    jest: require('jest/package.json').version,
    playwright:
      require('../../frontend/node_modules/playwright-core/package.json')
        .version,
    fixtures,
    jestTotal: raw.numTotalTests,
    passed: tests.filter((t) => t.status === 'passed').length,
    total: tests.length,
    successful:
      run.status === 0 &&
      raw.success &&
      raw.numTotalTests === checks.length &&
      fixtures.length === 8 &&
      new Set(fixtures.map((f) => f.fixture)).size === 8 &&
      fixtures.every((f) => f.status === 'passed') &&
      raw.numPassedTestSuites === specs.length,
    tests,
  };
  fs.writeFileSync(
    path.join(dir, 'execution.json'),
    JSON.stringify(record, null, 2),
  );
  const metrics = coverage ? require('./f01-coverage.cjs')(dir) : undefined;
  if (!require('./f01-render.cjs')(dir, record, metrics)) process.exitCode = 1;
  if (metrics) console.log(metrics.text);
} finally {
  if (fs.existsSync(file)) fs.unlinkSync(file);
  fs.rmdirSync(temp);
}
