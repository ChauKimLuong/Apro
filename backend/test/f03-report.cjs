const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync, execFileSync } = require('node:child_process');
const { database } = require('./f03-env.cjs');
const root = path.resolve(__dirname, '..');
const coverage = process.argv.includes('--coverage');
const specs = [
  'test/assignments.f03-spec.ts',
  'test/roles.f03-spec.ts',
  'test/scope.f03-spec.ts',
  'test/data.f03-spec.ts',
];
const modules = ['users', 'authorization', 'requests', 'workflow-execution'];
function verify() {
  execFileSync(process.execPath, ['prisma/db-f03.cjs', 'verify'], {
    cwd: root,
    stdio: 'inherit',
  });
  execFileSync(process.execPath, ['prisma/seed-f03.cjs', 'verify'], {
    cwd: root,
    stdio: 'inherit',
  });
}
verify();
const start = new Date();
const dir = path.join(
  root,
  'reports',
  'f03',
  start.toISOString().replace(/[:.]/g, '-'),
);
fs.mkdirSync(dir, { recursive: true });
console.log('F-03 • ' + database + ' • ' + dir);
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
        ...require('./jest-f03.cjs'),
        rootDir: root,
        ...(coverage && {
          collectCoverage: true,
          coverageProvider: 'babel',
          coverageDirectory: path.join(dir, 'coverage'),
          collectCoverageFrom: [
            'src/{' + modules.join(',') + '}/**/*.ts',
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
        setupFiles: ['<rootDir>/test/f03-env.cjs'],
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
      env: { ...process.env, F03_EVIDENCE: dir },
    },
  );
  if (run.error) throw run.error;
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const checks = raw.testResults.flatMap((s) =>
    s.assertionResults.map((a) => ({
      title: a.title,
      id: a.title.match(/TC-US-\d\d-\d\d/)?.[0],
      status: a.status,
      ms: a.duration,
      source: path.relative(root, s.name).split(path.sep).join('/'),
    })),
  );
  const fixtures = checks.filter((t) => t.source === specs[3]);
  const tests = checks.filter((t) => !fixtures.includes(t));
  const record = {
    command: coverage ? 'npm run test:f03:coverage' : 'npm run test:f03:report',
    scope: JSON.parse(
      fs.readFileSync(path.join(dir, 'scope-http.json'), 'utf8'),
    ),
    start: start.toISOString(),
    end: new Date().toISOString(),
    database,
    revision,
    node: process.version,
    jest: require('jest/package.json').version,
    playwright:
      require('../../frontend/node_modules/playwright-core/package.json')
        .version,
    stories: [
      'Phân công nhân sự',
      'Quản lý vai trò và quyền hạn',
      'Kiểm soát phạm vi truy cập',
    ],
    firstStory: 6,
    expectedFixtures: 5,
    fixtures,
    jestTotal: raw.numTotalTests,
    passed: tests.filter((t) => t.status === 'passed').length,
    total: tests.length,
    successful:
      run.status === 0 &&
      raw.success &&
      raw.numTotalTests === checks.length &&
      fixtures.length === 5 &&
      new Set(fixtures.map((f) => f.title)).size === 5 &&
      fixtures.every((f) => f.status === 'passed') &&
      raw.numPassedTestSuites === specs.length,
    tests,
  };
  fs.writeFileSync(
    path.join(dir, 'execution.json'),
    JSON.stringify(record, null, 2),
  );
  verify();
  for (const folder of ['screenshots', 'traces'])
    fs.mkdirSync(path.join(dir, folder), { recursive: true });
  for (const name of fs.readdirSync(dir)) {
    if (/^TC-US-0[678]-\d\d(?:-[a-zA-Z]+)?\.(png|zip)$/.test(name))
      fs.renameSync(
        path.join(dir, name),
        path.join(dir, name.endsWith('.png') ? 'screenshots' : 'traces', name),
      );
  }
  const metrics = coverage
    ? require('./f01-coverage.cjs')(dir, modules, 'F-03')
    : undefined;
  if (!require('./f03-render.cjs')(dir, record, metrics)) process.exitCode = 1;
  else {
    const archive = dir + (coverage ? '-coverage' : '-report') + '.zip';
    if (process.platform === 'win32')
      execFileSync('tar.exe', ['-a', '-cf', archive, '-C', dir, '.']);
    else execFileSync('zip', ['-qr', archive, '.'], { cwd: dir });
    console.log(archive);
  }
  if (metrics) console.log(metrics.text);
} finally {
  if (fs.existsSync(file)) fs.unlinkSync(file);
  fs.rmdirSync(temp);
}
