const fs = require('node:fs');
const path = require('node:path');
const catalog = require('./f01-cases.json');

module.exports = function render(dir, run, metrics) {
  const write = (file, value) => fs.writeFileSync(path.join(dir, file), value);
  const exists = (file) =>
    fs.existsSync(path.join(dir, file)) &&
    fs.statSync(path.join(dir, file)).size > 0;
  const rows = catalog.map((c) => {
    const matches = run.tests.filter((t) => t.id === c.id);
    const row = { ...c, ...matches[0] };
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
    run.total === 61 &&
    run.tests.length === 61 &&
    new Set(rows.map((r) => r.id)).size === 61 &&
    rows.every((r) => r.status === 'passed' && r.captured !== false);
  write('results.json', JSON.stringify({ ...run, ok, tests: rows }, null, 2));
  const summary =
    'F-01 • ' +
    run.passed +
    '/61 Pass • ' +
    (ok ? 'Đủ minh chứng' : 'Cần kiểm tra');
  console.log(summary, path.join(dir, 'report.html'));
  write(
    'README.md',
    '# ' +
      summary +
      '\n\nChạy trên máy local bằng npm run test:f01:report từ Apro/backend. Cần .env.test, dữ liệu nền QA, Chrome và Mailpit.\n\nMở report.html. results.json chứa danh mục đối chiếu Excel và execution.json chứa trạng thái Jest của lần chạy. Ảnh PNG và trace ZIP ghi lại bước xác minh của 4 ca UI, bỏ qua bước nhập mật khẩu và OTP. Xem trace từ Apro/frontend bằng node node_modules/playwright-core/cli.js show-trace <đường-dẫn-zip>.\n\nCập nhật test/f01-cases.json khi đổi danh mục Test Cases và Traceability Matrix. AC-01.1 cần xác nhận việc kích hoạt tự động. Đây là kết quả local, chưa đánh giá CI.\n' +
      (metrics?.md ?? ''),
  );
  write('report.html', require('./f01-html.cjs')(rows, run, summary, metrics));
  return ok;
};
