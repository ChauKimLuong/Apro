module.exports = (rows, run, summary, metrics) => {
  const esc = (v) =>
    String(v)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;');
  const date = new Date(run.start).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
  });
  const parts = run.stories ?? [
    'Vòng đời tài khoản',
    'Đăng nhập và quản lý phiên',
    'Đổi và khôi phục mật khẩu',
  ];
  return `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${summary}</title>
<style>body{max-width:1110px;margin:auto;padding:4vw;font:16px/1.5 system-ui;color:#17334a}a{color:#086859}h1,h2{line-height:1.2}header{border-top:6px solid #087663;padding-top:18px}small{color:#506072}section{display:flex;flex-wrap:wrap;gap:12px;margin:24px 0}section a{flex:1;min-width:180px;font-size:14px}img{width:100%;border:1px solid #ddd}table{width:100%;border-collapse:collapse;text-align:left;font-size:14px}th,td{padding:9px;border-bottom:1px solid #d9e2e6}th{background:#eff5f5}b{color:#087350}strong{color:#a42616}article{overflow:auto}tr{break-inside:avoid}h2{break-after:avoid}input{padding:10px;width:100%;max-width:420px}@media print{input{display:none}body{padding:0}table{font-size:10px}section a{min-width:100px}}</style>
<header>APRO / KIỂM THỬ PHẦN MỀM / LOCAL<h1>${summary}</h1>
${date} (UTC+7) · ${Math.round((Date.parse(run.end) - Date.parse(run.start)) / 1000)} giây · Nền ${esc(run.revision)} có thay đổi cục bộ<br>
<small>${run.database} · Node ${run.node} · Jest ${run.jest} · Playwright ${run.playwright}</small></header>${metrics?.block ?? ''}
<p>Jest ghi nhận ${run.jestTotal} kiểm tra. Dữ liệu nền đạt ${run.fixtures.filter((f) => f.status === 'passed').length}/${run.expectedFixtures ?? 8} kiểm tra, được tính riêng với ${rows.length} ca nghiệp vụ.</p>
<p>${['Unit', 'Integration', 'API', 'E2E/UI'].map((l) => l + ' ' + rows.filter((r) => r.level === l && r.status === 'passed').length + '/' + rows.filter((r) => r.level === l).length).join(' &nbsp; · &nbsp; ')}</p>
<a href="results.json">Kết quả JSON</a> · <a href="execution.json">Lượt chạy Jest</a> · <a href="README.md">Hướng dẫn</a>
<section>${rows
    .filter((r) => r.captured)
    .map(
      (r) =>
        `<a href="${r.image}"><img src="${r.image}" alt="${r.id}">${r.id} · ${esc(r.title)}</a>`,
    )
    .join('')}</section>
<p>Kết quả chạy trên máy cục bộ, chưa đánh giá CI.</p>
<input type="search" placeholder="Tìm mã ca, AC, tầng hoặc kết quả" oninput="document.querySelectorAll('article.cases tbody tr').forEach(r=>r.hidden=!r.textContent.toLowerCase().includes(this.value.toLowerCase()))">
${parts
  .map((name, i) => {
    const us = 'US-0' + (i + (run.firstStory ?? 1)),
      group = rows.filter((r) => r.id.startsWith('TC-' + us + '-'));
    return `<h2>${us} · ${name} (${group.filter((r) => r.status === 'passed').length}/${group.length})</h2><article class="cases"><table><thead><tr><th>Test Case</th><th>Nội dung</th><th>Tầng</th><th>Kết quả</th><th>ms</th></tr></thead><tbody>${group.map((r) => `<tr><td style="white-space:nowrap">${r.id}<br><small>${r.ac.join(', ')}</small></td><td>${esc(r.title)}<br><small>${esc(r.type)} · ${esc(r.source || '—')}</small> ${r.captured ? '<a href="' + r.trace + '">Trace ZIP</a>' : r.captured === false ? 'Thiếu ảnh hoặc trace' : ''}</td><td>${r.level}</td><td>${r.status === 'passed' ? '<b>Pass</b>' : '<strong>' + esc(r.status) + '</strong>'}</td><td>${r.ms ?? '—'}</td></tr>`).join('')}</tbody></table></article>`;
  })
  .join('')}</html>`;
};
