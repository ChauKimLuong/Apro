const fs = require('node:fs');
const path = require('node:path');
const catalog = require('./f02-cases.json');

module.exports = function render(dir, run, metrics) {
  const write = (file, value) => fs.writeFileSync(path.join(dir, file), value);
  const exists = (file) =>
    fs.existsSync(path.join(dir, file)) &&
    fs.statSync(path.join(dir, file)).size > 0;
  const rows = catalog.map((c) => {
    const matches = run.tests.filter((t) => t.id === c.id);
    const row = { ...matches[0], ...c };
    if (matches.length === 1 && matches[0].title !== c.id + ' | ' + c.title)
      row.status = 'title mismatch';
    if (matches.length !== 1)
      row.status = matches.length ? 'duplicate' : 'missing';
    if (c.level === 'E2E/UI') {
      row.image = 'screenshots/' + c.id + '.png';
      row.trace = 'traces/' + c.id + '.zip';
      row.captured = exists(row.image) && exists(row.trace);
    }
    return row;
  });
  const ok =
    run.successful &&
    catalog.length === 52 &&
    rows.filter((r) => r.captured).length === 3 &&
    run.total === 52 &&
    run.tests.length === 52 &&
    new Set(rows.map((r) => r.id)).size === 52 &&
    rows.every((r) => r.status === 'passed' && r.captured !== false);
  write(
    'results.json',
    JSON.stringify(
      { ...run, ok, coverage: metrics?.rows, tests: rows },
      null,
      2,
    ),
  );
  const summary =
    'F-02 • ' +
    run.passed +
    '/52 Pass • ' +
    (ok ? 'Đủ minh chứng' : 'Cần kiểm tra');
  console.log(summary, path.join(dir, 'report.html'));
  write(
    'README.md',
    '# ' +
      summary +
      '\n\nMở report.html sau khi giải nén. results.json ghi kết quả theo mã ca, tầng và tiêu chí chấp nhận. execution.json lưu kết quả Jest, gồm 5 kiểm tra nền tính riêng. Thư mục screenshots và traces lưu minh chứng sau khi tải lại của ba ca giao diện. Xem trace từ Apro/frontend bằng node node_modules/playwright-core/cli.js show-trace <đường-dẫn-zip>.\n\nChạy tại Apro/backend với Chrome, PostgreSQL, .env.test.f02 và dữ liệu F-02 bằng npm run test:f02:' +
      (metrics ? 'coverage' : 'report') +
      '. Đối chiếu dữ liệu trước và sau chạy bằng prisma/seed-f02.cjs verify. Kết quả cục bộ, chưa đánh giá CI. Danh mục test/f02-cases.json khớp Test Cases và Traceability Matrix trong Apro_Test_Management.xlsx.\n\n' +
      (metrics?.md ?? ''),
  );
  write('report.html', require('./f01-html.cjs')(rows, run, summary, metrics));
  return ok;
};
