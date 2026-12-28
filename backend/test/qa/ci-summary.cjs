const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createCoverageMap } = require('istanbul-lib-coverage');
const { createContext } = require('istanbul-lib-report');
const reports = require('istanbul-reports');
const out = path.resolve('reports/ci');
const sha =
  process.env.GITHUB_SHA ||
  require('node:child_process')
    .execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' })
    .trim();
const url = process.env.GITHUB_RUN_ID
  ? process.env.GITHUB_SERVER_URL +
    '/' +
    process.env.GITHUB_REPOSITORY +
    '/actions/runs/' +
    process.env.GITHUB_RUN_ID
  : null;
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const all = createCoverageMap({});
const cases = [],
  groups = [];
const modules = [
  'authorization',
  'form-templates',
  'requests',
  'workflow-execution',
  'workflows',
];
const extended = [...modules, 'auth', 'users', 'organization', 'mail'];
const scopes = {};
for (const [suite, count] of Object.entries({
  f01: 61,
  f02: 52,
  f03: 25,
  qa: 186,
})) {
  const dir = path.join(out, suite);
  const catalog = read(
    suite === 'qa' ? 'test/qa/cases.json' : 'test/' + suite + '-cases.json',
  );
  const run = read(path.join(dir, 'execution.json'));
  const result = read(path.join(dir, 'results.json'));
  assert(run.revision && sha.startsWith(run.revision), suite + ' revision');
  const ids = catalog.map((t) => t.id).sort();
  assert.equal(ids.length, count);
  assert.deepEqual(run.tests.map((t) => t.id).sort(), ids);
  const rows = suite === 'qa' ? result.cases : result.tests;
  assert.deepEqual(rows.map((t) => t.id).sort(), ids);
  const passed = run.tests.filter((t) => t.status === 'passed').length;
  for (const t of rows) {
    const raw = run.tests.find((x) => x.id === t.id);
    assert.equal(raw.status, t.jest || t.status);
    cases.push({
      suite,
      id: t.id,
      feature: t.feature || 'F-' + suite.slice(1),
      title: t.title,
      level: t.level,
      ms: raw.ms,
      status:
        raw.status === 'passed'
          ? 'Pass'
          : t.status === 'Blocked'
            ? 'Blocked'
            : 'Fail',
      start: run.start,
    });
  }
  groups.push({
    suite,
    count,
    passed,
    fixtures: run.fixtures?.length || 0,
    valid: suite === 'qa' ? passed === count : result.ok === true,
  });
  all.merge(read(path.join(dir, 'coverage/coverage-final.json')));
}
assert.equal(new Set(cases.map((t) => t.id)).size, 324);
for (const [scope, dirs] of Object.entries({
  core: modules,
  backend: extended,
})) {
  const map = createCoverageMap({});
  for (const module of dirs) {
    const root = path.resolve('src', module);
    for (const file of fs.readdirSync(root, { recursive: true })) {
      if (!file.endsWith('.ts') || /\.(spec|d)\.ts$/.test(file)) continue;
      map.addFileCoverage(all.fileCoverageFor(path.join(root, file)));
    }
  }
  const ctx = createContext({
    dir: path.join(out, 'coverage-' + scope),
    coverageMap: map,
  });
  for (const type of ['html', 'json-summary', 'lcovonly'])
    reports.create(type).execute(ctx);
  scopes[scope] = {
    files: map.files().length,
    modules: dirs,
    ...map.getCoverageSummary().toJSON(),
  };
}
const passed = cases.filter((t) => t.status === 'Pass').length;
const lines = scopes.core.lines;
const summary = [
  '## Apro · ' + passed + '/324 cases passed',
  '',
  'Suite | Passed | Fixtures',
  '---|---:|---:',
  ...groups.map(
    (g) => g.suite + ' | ' + g.passed + '/' + g.count + ' | ' + g.fixtures,
  ),
  '',
  'Scope | Lines | Statements | Functions | Branches',
  '---|---:|---:|---:|---:',
  ...Object.entries(scopes).map(([k, v]) =>
    [
      k,
      ...['lines', 'statements', 'functions', 'branches'].map(
        (m) => v[m].pct + '%',
      ),
    ].join(' | '),
  ),
  '',
  'Core lines covered: ' +
    lines.covered +
    '/' +
    lines.total +
    ' (target ≥ 70%). US-40 counted once.',
  '',
].join('\n');
console.log(summary);
fs.writeFileSync(
  path.join(out, 'summary.json'),
  JSON.stringify(
    {
      sha,
      url,
      groups,
      scopes,
      passed,
      cases: cases.sort((a, b) => a.id.localeCompare(b.id)),
    },
    null,
    2,
  ),
);
fs.writeFileSync(path.join(out, 'summary.md'), summary);
if (process.env.GITHUB_STEP_SUMMARY)
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
assert(
  groups.every((g) => g.valid),
  'Suite, fixture or evidence failure',
);
assert.equal(passed, 324);
assert(
  lines.total > 0 && lines.covered * 100 >= lines.total * 70,
  'Core line coverage below 70%',
);
