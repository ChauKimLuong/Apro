// Usage: node test/security/verify.cjs <scanDir> <f01Dir> <f02Dir> <f03Dir> <qaDir>
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const [out, ...dirs] = process.argv.slice(2);
const read = (dir, name) =>
  JSON.parse(fs.readFileSync(path.join(dir, name + '.json'), 'utf8'));
const scan = read(out, 'scan'),
  deny = read(out, 'dir'),
  history = read(out, 'git');
assert(!scan.shallow && scan.scans.length === 2);
assert.deepEqual(
  scan.scans.map((x) => x.count),
  [deny.length, history.length],
);
assert.equal(
  scan.sha,
  require('node:child_process')
    .execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' })
    .trim(),
);
const groups = ['f01', 'f02', 'f03', 'qa'],
  cases = new Map(),
  runs = [];
for (const [i, suite] of groups.entries()) {
  const r = read(dirs[i], 'execution'),
    catalog = read(
      __dirname,
      suite === 'qa' ? '../qa/cases' : '../' + suite + '-cases',
    );
  assert(scan.sha.startsWith(r.revision) && r.revision.length >= 7);
  assert.equal(r.tests.length, [61, 52, 25, 183][i]);
  assert.deepEqual(
    r.tests.map((x) => x.id).sort(),
    catalog.map((x) => x.id).sort(),
  );
  runs.push({
    suite,
    database: r.database,
    start: r.start,
    end: r.end,
    revision: r.revision,
    count: r.tests.length,
    passed: r.tests.filter((x) => x.status === 'passed').length,
  });
  for (const t of r.tests) {
    const c = catalog.find((x) => x.id === t.id);
    cases.set(t.id.slice(6), {
      id: t.id,
      title: c.title,
      level: c.level,
      suite,
      status: t.status,
      ms: t.ms,
      source: t.source || 'test/qa/matrix.spec.cjs',
    });
  }
}
assert.equal(cases.size, 321);
const scope = read(dirs[2], 'scope-http'),
  obs = read(dirs[3], 'observations');
const rows = [];
function add(key, evidence, valid = true, kind = 'Trái quyền') {
  const c = cases.get(key);
  assert(c && !rows.some((x) => x.id === c.id), key);
  rows.push({ ...c, kind, evidence, pass: c.status === 'passed' && valid });
}
for (const key of '01-06 01-09 04-14 04-15 05-20 07-05 07-06 07-07 07-08'.split(
  ' ',
))
  add(
    key,
    key === '07-08'
      ? 'HTTP 403 sau khi thu hồi nguồn quyền cuối cùng.'
      : 'Bộ kiểm thử xác nhận HTTP 403.',
  );
for (const key of '01-12 02-07 02-08 02-15 03-04 03-11 03-27'.split(' '))
  add(
    key,
    'Bộ kiểm thử xác nhận HTTP 401 khi phiên không còn hợp lệ hoặc thiếu phiên.',
  );
for (const [id, expected, keys] of [
  ['08-03', 404, ['unassignedDetail', 'unassignedTask']],
  ['08-04', 404, ['otherUnit-detail', 'otherUnit-progress']],
  ['08-05', 403, ['foreignAssignment']],
  ['08-06', 400, ['missing', 'invalid']],
  ['08-07', 404, ['attachment', 'submittedAttachment']],
]) {
  const actual = keys.map((x) => scope[x]);
  add(
    id,
    actual.map((x) => x.status + ' ' + x.code).join(' · '),
    actual.every((x) => x.status === expected),
  );
}
for (const [name, ids] of Object.entries({
  403: '12-05 12-06 22-05 24-05 24-06 24-07 34-04 36-03 38-08',
  404: '13-06 20-03 23-03 30-03 30-04 30-05 31-04 31-05 34-03 37-05 37-06 39-04',

  '403/200': '39-06',
})) {
  for (const key of ids.split(' ')) {
    const x = obs['TC-US-' + key];
    const http = x.http.filter((r) => r[3] >= 400);
    const filtered =
      key === '39-06' &&
      !http.length &&
      x.http.some((r) => r[2] === '/approval-tasks/inbox' && r[3] === 200);
    const valid =
      filtered ||
      (http.length === (['13-06', '34-04'].includes(key) ? 2 : 1) &&
        http.every((r) => name.split('/').includes(String(r[3]))));
    add(
      key,
      filtered
        ? 'Đã lọc dữ liệu sau thu hồi quyền'
        : http.map((r) => r[1] + ' ' + r[3] + ' ' + (r[4] || '')).join(' · '),
      x.status === 'Pass' && valid,
    );
  }
}
for (const [id, text] of [
  ['16-04', 'Loại người gửi khỏi tập người duyệt.'],
  [
    '16-05',
    'Không giao việc và không gửi thông báo cho người bị thu hồi quyền.',
  ],
  ['38-06', 'Chỉ hiện 3 trong 7 hồ sơ trong phạm vi quản lý.'],
])
  add(id, text, obs['TC-US-' + id].status === 'Pass', 'Kiểm soát phạm vi');
rows.sort((a, b) => a.id.localeCompare(b.id));
const direct = rows.filter((x) => x.kind === 'Trái quyền'),
  guards = rows.filter((x) => x.kind !== 'Trái quyền');
const findings = [...deny, ...history],
  unresolved = findings.filter((x) => x.identicalToNestBadge !== true);
const result = {
  sha: scan.sha,
  runs,
  rows,
  direct: direct.length,
  blocked: direct.filter((x) => x.pass).length,
  guards: guards.length,
  guardPass: guards.filter((x) => x.pass).length,
  alerts: findings.length,
  unresolved: unresolved.length,
  pass: rows.every((x) => x.pass) && !unresolved.length,
};
fs.writeFileSync(
  path.join(out, 'result.json'),
  JSON.stringify(result, null, 2),
);
console.log(
  result.direct,
  result.blocked,
  result.guards,
  result.guardPass,
  result.alerts,
  result.unresolved,
  rows.filter((x) => !x.pass).map((x) => x.id),
);
if (!result.pass) process.exitCode = 1;
