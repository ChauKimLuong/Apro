const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict'),
  { execFileSync } = require('node:child_process'),
  { stripVTControlCharacters: clean } = require('node:util');
const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
const catalog = require('./cases.json');
module.exports = function render(dir) {
  dir = path.resolve(dir);
  const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const run = read('execution.json'),
    obs = read('observations.json'),
    files = fs.readdirSync(dir);
  const { tests, ...meta } = run;
  const rows = catalog
    .filter(
      (x) =>
        run.feature === 'all' ||
        x.feature.split(', ').includes('F-' + run.feature),
    )
    .map((x) => {
      const t = tests.find((y) => y.id === x.id),
        o = obs[x.id];
      assert(t && o && (t.status === 'passed') === (o.status === 'Pass'), x.id);
      return {
        ...x,
        ...o,
        error: o.error ? clean(o.error) : undefined,
        ms: t.ms,
        jest: t.status,
        files: files.filter((f) => f.startsWith(x.id + '-')),
      };
    });
  // KPI-02 has its own timing report and is outside the functional catalog.
  const timings = tests.filter((t) => t.id === 'KPI-02');
  if (timings.length) {
    assert.equal(run.feature, '09');
    assert.equal(timings.length, 1);
    assert.equal(
      timings[0].status === 'passed',
      obs['KPI-02'].status === 'Pass',
    );
  }
  assert.equal(tests.length - timings.length, rows.length);
  if (run.feature === 'all') assert.equal(rows.length, 183);
  const coverage = run.coverage ? read('coverage/coverage-summary.json') : null;
  const lines = {};
  if (coverage)
    for (const [name, data] of Object.entries(coverage)) {
      const key = name.replaceAll('\\', '/').match(/\/src\/([^/]+)\//)?.[1];
      if (
        ![
          'authorization',
          'form-templates',
          'workflows',
          'workflow-execution',
          'requests',
        ].includes(key)
      )
        continue;
      const item = (lines[key] ??= { covered: 0, total: 0 });
      for (const k of ['covered', 'total']) item[k] += data.lines[k];
    }
  const sum = Object.values(lines).reduce(
    (a, x) => ({ covered: a.covered + x.covered, total: a.total + x.total }),
    { covered: 0, total: 0 },
  );
  if (coverage) {
    assert.equal(Object.keys(lines).length, 5);
    lines.total = sum;
  }
  const groups = [...new Set(rows.flatMap((x) => x.feature.split(', ')))];
  const page = (base, title, data) => {
    const counts = Object.fromEntries(
      ['Pass', 'Fail', 'Blocked'].map((s) => [
        s,
        data.filter((x) => x.status === s).length,
      ]),
    );
    const json = base === 'report' ? 'results.json' : base + '.json';
    fs.writeFileSync(
      path.join(dir, json),
      JSON.stringify(
        { ...meta, scope: title, counts, lines, cases: data },
        null,
        2,
      ),
    );
    const html = `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Apro · ${title}</title><style>body{max-width:970px;margin:36px auto;padding:0 18px;font:16px/1.55 system-ui;color:#182f42}a{color:#13587b}article{border-top:1px solid #bccbd4;margin:26px 0;padding:8px 0}h2{font-size:19px}pre,p{white-space:pre-wrap;overflow-wrap:anywhere}pre{font-size:14px;background:#f4f7fa;padding:12px}strong{color:#056744}.Fail{color:#af281a}.Blocked{color:#835109}nav a{margin-right:12px}summary{cursor:pointer}article:target{border-top:4px solid #166899}</style>
 <nav><a href="report.html">Apro</a>${groups.map((g) => '<a href="' + g + '.html">' + g + '</a>').join('')}</nav><h1>${title} · ${data.length} ca kiểm thử</h1>
 <h2>${counts.Pass} đạt　${counts.Fail} không đạt　${counts.Blocked} bị chặn</h2>
 <p>${new Date(run.start).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} UTC+7 · Nền ${run.revision} và thay đổi cục bộ<br>PostgreSQL · ${run.database} · 20 tài khoản, 12 mẫu ban đầu</p>
 <p><a href="${json}">Kết quả JSON</a> · <a href="execution.json">Jest</a> · <a href="observations.json">Quan sát</a></p>
 <p>Jest và Supertest kiểm tra API cùng dữ liệu lưu. Các ca giao diện kết hợp thiết lập qua API với Playwright trên Chrome. Jest ghi nhận cả ca bị chặn là failed. US-40 liên kết F-08, F-09 và F-10, chỉ tính một lần trong tổng hợp.</p>
 ${
   coverage
     ? '<h3><a href="coverage/index.html">Độ phủ dòng của toàn lượt chạy</a></h3>' +
       Object.entries(lines)
         .map(
           ([k, v]) =>
             k +
             '　' +
             v.covered +
             '/' +
             v.total +
             '　' +
             ((100 * v.covered) / v.total).toFixed(2) +
             '%',
         )
         .join('<br>')
     : ''
 }
 <p>${data
   .filter((x) => x.status !== 'Pass')
   .map((x) => '<a href="#' + x.id + '">' + x.id + '</a>')
   .join(' · ')}</p>
 ${data.map((x) => `<article id="${x.id}"><h2><strong class="${x.status}">${x.status}</strong>　${x.id} · ${esc(x.title)}</h2>${esc(x.feature)} · ${esc(x.ac)} · ${x.level} · ${x.ms} ms<p>${esc(x.pre)}</p><p>${esc(x.action)}</p><b>Kỳ vọng</b><p>${esc(x.expected)}</p><b>Quan sát</b><pre>${esc(x.error || 'Các kiểm tra trong kịch bản đều đạt.')}\n${esc(x.http.map((a) => a.filter(Boolean).join(' ')).join('\n'))}</pre>${x.details.length ? '<pre>' + esc(JSON.stringify(x.details, null, 2)) + '</pre>' : ''}${x.files.map((f) => '<a href="' + f + '">' + f + '</a>').join(' · ')}</article>`).join('')}</html>`;
    fs.writeFileSync(path.join(dir, base + '.html'), html);
    console.log(title, counts);
  };
  page(
    'report',
    run.feature === 'all' ? 'F-04 đến F-14' : 'F-' + run.feature,
    rows,
  );
  for (const g of groups)
    page(
      g,
      g,
      rows.filter((x) => x.feature.split(', ').includes(g)),
    );
  fs.writeFileSync(
    path.join(dir, 'README.md'),
    '# Apro QA\n\nMở report.html sau khi giải nén. Chạy lại tại backend với npm run test:' +
      (run.feature === 'all' ? 'qa' : 'f' + run.feature) +
      ':' +
      (run.coverage ? 'coverage' : 'report') +
      '. Mỗi lượt tạo và xóa DB QA riêng. Xem test/qa/README.md để biết phạm vi.\n',
  );
  if (process.platform === 'win32')
    execFileSync('tar.exe', ['-a', '-cf', dir + '.zip', '-C', dir, '.']);
  else execFileSync('zip', ['-qr', dir + '.zip', '.'], { cwd: dir });
  console.log(dir);
};
if (require.main === module) module.exports(process.argv[2]);
