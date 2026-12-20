const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

module.exports = (
  dir,
  modules = ['auth', 'users', 'mail'],
  feature = 'F-01',
) => {
  const base = path.join(dir, 'coverage');
  const read = (name) => fs.readFileSync(path.join(base, name), 'utf8');
  const summary = JSON.parse(read('coverage-summary.json'));
  assert(read('lcov.info').includes('SF:') && read('index.html').length);
  const keys = ['lines', 'statements', 'functions', 'branches'];
  const files = Object.keys(summary).filter((k) => k !== 'total');
  const rows = [];
  for (const m of modules) {
    const folder = path.resolve(__dirname, '../src', m);
    const expected = fs
      .readdirSync(folder, { recursive: true })
      .filter((f) => f.endsWith('.ts') && !/\.(spec|d)\.ts$/.test(f))
      .map((f) => path.join(folder, f));
    const actual = files.filter((f) =>
      path.normalize(f).startsWith(folder + path.sep),
    );
    assert.deepEqual(
      actual.map((f) => path.normalize(f)).sort(),
      expected.sort(),
      'Thiếu tệp coverage trong ' + m,
    );
    const totals = {};
    for (const key of keys) {
      const sum = (field) =>
        actual.reduce((s, f) => s + summary[f][key][field], 0);
      const covered = sum('covered'),
        total = sum('total');
      totals[key] = {
        covered,
        total,
        pct: total ? Math.floor((10000 * covered) / total) / 100 : null,
      };
    }
    rows.push({ name: m, count: actual.length, ...totals });
  }
  assert.equal(
    rows.reduce((s, r) => s + r.count, 0),
    files.length,
  );
  rows.push({ name: 'Tổng', count: files.length, ...summary.total });
  const format = (t) =>
    t.covered + '/' + t.total + ' (' + (t.pct ?? '—') + '%)';
  const text = rows
    .map(
      (r) =>
        '| ' +
        [r.name, r.count, ...keys.map((k) => format(r[k]))].join(' | ') +
        ' |',
    )
    .join('\n');
  const note =
    'Phạm vi backend gồm ' +
    modules.map((m) => 'src/' + m).join(', ') +
    ' và bao gồm cả nghiệp vụ nhân sự dùng chung. Loại tệp *.spec.ts và *.d.ts. Tỷ lệ gộp tính trên tổng số phần tử đo được. Báo cáo chưa đo frontend và chưa đánh giá chỉ số TC2.5 của năm mô-đun cốt lõi.';
  const md = [
    '## Độ phủ mã nguồn ' + feature,
    '',
    note,
    '',
    '| Mô-đun | Tệp | Dòng | Câu lệnh | Hàm | Nhánh |',
    '|---|---:|---:|---:|---:|---:|',
    text,
    '',
    '[Xem từng dòng mã](coverage/index.html) · [LCOV](coverage/lcov.info) · [JSON](coverage/coverage-summary.json)',
    '',
  ].join('\n');
  const block =
    '<h2>Độ phủ mã nguồn backend</h2><p>' +
    note +
    '</p><article><table><thead><tr><th>Mô-đun</th><th>Tệp</th><th>Dòng</th><th>Câu lệnh</th><th>Hàm</th><th>Nhánh</th></tr></thead><tbody>' +
    rows
      .map(
        (r) =>
          '<tr><td>' +
          r.name +
          '</td><td>' +
          r.count +
          '</td>' +
          keys.map((k) => '<td>' + format(r[k]) + '</td>').join('') +
          '</tr>',
      )
      .join('') +
    '</tbody></table></article><p><a href="coverage/index.html">Chi tiết từng tệp</a> · <a href="coverage/lcov.info">LCOV</a> · <a href="coverage/coverage-summary.json">JSON coverage</a></p>';
  return { md, block, text, rows };
};
