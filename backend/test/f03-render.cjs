const fs = require('node:fs');
const path = require('node:path');
const catalog = require('./f03-cases.json');

const images = {
  'TC-US-06-01': ['B', 'A'],
  'TC-US-07-07': ['after', 'before'],
  'TC-US-08-01': ['detail', 'inbox', 'step'],
};
const expected = [10, 8, 7].flatMap((n, i) =>
  Array.from(
    { length: n },
    (_, k) => 'TC-US-0' + (6 + i) + '-' + String(k + 1).padStart(2, '0'),
  ),
);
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
    if (images[c.id]) {
      row.images = images[c.id].map(
        (s) => 'screenshots/' + c.id + '-' + s + '.png',
      );
      row.image = row.images[0];
      row.trace = 'traces/' + c.id + '.zip';
      row.captured = row.images.every(exists) && exists(row.trace);
    }
    return row;
  });
  const ok =
    run.successful &&
    expected.every((id) => catalog.some((c) => c.id === id)) &&
    exists('scope-http.json') &&
    run.scope.sameUnit?.unchanged === true &&
    catalog.length === 25 &&
    rows.filter((r) => r.captured).length === 3 &&
    run.total === 25 &&
    run.tests.length === 25 &&
    new Set(rows.map((r) => r.id)).size === 25 &&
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
    'F-03 • ' +
    run.passed +
    '/25 Pass • ' +
    (ok ? 'Đủ minh chứng' : 'Cần kiểm tra');
  console.log(summary, path.join(dir, 'report.html'));
  write(
    'README.md',
    '# ' +
      summary +
      '\n\nMở report.html sau khi giải nén. results.json ghi kết quả theo mã ca, tầng và tiêu chí chấp nhận. execution.json lưu kết quả Jest, gồm 5 kiểm tra nền tính riêng. Thư mục screenshots và traces lưu 7 ảnh và 3 trace Playwright. Ca TC-US-07-07 kết hợp API với giao diện. scope-http.json ghi đối chiếu phạm vi truy cập. Xem trace từ Apro/frontend bằng node node_modules/playwright-core/cli.js show-trace <đường-dẫn-zip>.\n\nChạy tại Apro/backend với Chrome, PostgreSQL, .env.test.f03 và dữ liệu F-03 bằng npm run test:f03:' +
      (metrics ? 'coverage' : 'report') +
      '. Đối chiếu dữ liệu trước và sau chạy bằng prisma/seed-f03.cjs verify. Kết quả cục bộ, chưa đánh giá CI. TC-US-06-01 kiểm tra lại nhãn Kiêm nhiệm. TC-US-08-03 áp dụng AC-08.1 đã làm rõ, chỉ cho người duyệt xem hồ sơ được giao. Danh mục test/f03-cases.json khớp Test Cases và Traceability Matrix trong Apro_Test_Management.xlsx.\n\n' +
      (metrics?.md ?? ''),
  );
  const html = require('./f01-html.cjs')(rows, run, summary, metrics);
  const evidence = rows
    .filter((r) => r.captured)
    .map(
      (r) =>
        '<li>' +
        r.id +
        ' · ' +
        r.images
          .map(
            (file) =>
              '<a href="' + file + '">' + file.split('/').pop() + '</a>',
          )
          .join(' · ') +
        '</li>',
    )
    .join('');
  write(
    'report.html',
    html.replace(
      '</section>',
      '</section><details><summary>Ảnh đối chiếu và phản hồi API</summary><ul>' +
        evidence +
        '</ul><a href="scope-http.json">Đối chiếu HTTP của US-08</a></details><p>TC-US-06-01 kiểm tra nhãn Kiêm nhiệm. TC-US-08-03 kiểm tra việc từ chối xem hồ sơ cùng phòng giao cho người khác theo AC-08.1 đã cập nhật.</p>',
    ),
  );
  return ok;
};
