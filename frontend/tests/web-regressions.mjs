import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { access, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import next from 'next';
import { chromium } from 'playwright-core';
import company from '../../backend/prisma/ciood/company.cjs';

// The QA runner provisions the accounts and starts Nest on a temporary port.
const { QA_DB, QA_DIR, APRO_API_URL, DATABASE_URL } = process.env;
assert.match(QA_DB, /^apro_ciood_qa_all_[a-f0-9]{12}$/);
assert.equal(new URL(DATABASE_URL).pathname, '/' + QA_DB);
assert.match(APRO_API_URL, /^http:\/\/127\.0\.0\.1:\d+$/);
assert(QA_DIR && company.dir);
await access('.next/BUILD_ID');
const web = next({ dev: false, hostname: '127.0.0.1', dir: process.cwd() });
let browser, server, baseURL;
const results = [];
const button = (page, name) => page.getByRole('button', { name, exact: true });

async function signedIn(user, width = 1366) {
  const context = await browser.newContext({
    baseURL, locale: 'vi-VN', viewport: { width, height: 850 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  await page.goto('/login');
  await page.locator('#login-email').fill(company.email(user));
  await page.locator('input[type=password]').fill(company.password(user));
  await page.locator('form.auth-form button.auth-submit').click();
  await page.waitForURL('**/dashboard');
  return page;
}

async function compose(page) {
  await page.goto('/requests/new');
  await page.getByLabel('Tạo yêu cầu từ mẫu YÊU CẦU SỬA CHỮA THIẾT BỊ').click();
  await page.locator('#field-tai_san').fill('QA-WEB-28');
  await page.locator('#field-uu_tien').selectOption({ label: 'Bình thường' });
  await page.locator('#field-su_co').fill('Kiểm tra lưu và khôi phục bản nháp');
}

async function check(id, name, run) {
  try {
    await run();
    results.push({ id, name, passed: true });
    console.log('PASS', id, name);
  } catch (error) {
    results.push({ id, name, passed: false });
    console.error('FAIL', id, name, error.message);
    process.exitCode = 1;
  } finally {
    await Promise.all(browser.contexts().map((context) => context.close()));
  }
}

try {
  await web.prepare();
  server = createServer(web.getRequestHandler());
  await new Promise((resolve, reject) =>
    server.once('error', reject).listen(0, '127.0.0.1', resolve),
  );
  baseURL = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({
    headless: true,
    ...(process.env.APRO_E2E_CHROME ? { executablePath: process.env.APRO_E2E_CHROME } : { channel: 'chrome' }),
  });

  await check('WEB-01', 'Xóa nhật ký đã tải khi xuất CSV bị từ chối', async () => {
    const page = await signedIn('an');
    await page.goto('/audit');
    const list = page.locator('.audit-events');
    await list.waitFor();
    // Reproduce the denial during export independently of the focus refresh.
    await page.route('**/api/requests/audit-logs**', (route) =>
      route.fulfill({ status: 403, json: { message: 'Đã thu hồi quyền' } }),
    );
    const denied = page.waitForResponse((r) =>
      r.url().includes('/api/requests/audit-logs') && r.status() === 403,
    );
    let downloaded = false;
    page.on('download', () => { downloaded = true; });
    await button(page, 'Xuất CSV').click();
    await denied;
    await list.waitFor({ state: 'detached' });
    await button(page, 'Xuất CSV').waitFor({ state: 'detached' });
    assert.equal(downloaded, false);
  });

  await check('WEB-02', 'Nháp hủy còn trong lịch sử, chỉ chủ đơn xem được', async () => {
    const page = await signedIn('ha');
    await compose(page);
    await button(page, 'Lưu bản nháp').click();
    await page.waitForURL(/\/requests\/[a-f0-9-]{36}$/);
    const path = new URL(page.url()).pathname;
    await button(page, 'Hủy yêu cầu').click();
    const result = page.waitForResponse((r) => r.url().endsWith(path + '/cancel'));
    await button(page, 'Xác nhận').click();
    const { request } = await (await result).json();
    assert.equal(request.status, 'CANCELLED');
    assert.equal(request.submittedAt, null);
    await page.getByText('QA-WEB-28', { exact: true }).first().waitFor();
    await page.goto('/requests');
    await page.getByLabel('Trạng thái yêu cầu', { exact: true }).selectOption({ label: 'Đã hủy' });
    await page.locator('main a[href*="' + path + '"]').first().click();
    await page.getByText('QA-WEB-28', { exact: true }).first().waitFor();
    for (const action of ['Tiếp tục soạn', 'Gửi phê duyệt', 'Hủy yêu cầu']) {
      assert.equal(await button(page, action).count(), 0);
    }
    const other = await signedIn('dung');
    await other.goto(path);
    await other.getByText(/Không tìm thấy đơn/).first().waitFor();
    assert.equal(await other.getByText('QA-WEB-28', { exact: true }).count(), 0);
  });

  await check('WEB-03', 'Tra cứu tiếng Việt theo mẫu, họ tên và đơn vị', async () => {
    const page = await signedIn('an');
    await page.goto('/request-lookup');
    const search = page.getByPlaceholder(/Tìm mã YC/);
    const find = async (term) => {
      const response = page.waitForResponse((r) =>
        r.url().includes('/api/') && new URL(r.url()).searchParams.get('search') === term,
      );
      await search.fill(term);
      const result = await response;
      assert.equal(result.status(), 200);
      const { total, items } = await result.json();
      assert(total > 0, term);
      return { total, ids: items.map((row) => row.id) };
    };
    for (const [withMarks, plain] of [
      ['nghỉ phép', 'nghi phep'],
      ['Nguyễn Thu Hà', 'nguyen thu ha'],
      ['Phòng Kinh doanh', 'phong kinh doanh'],
      ['Đăng ký', 'dang ky'],
    ]) {
      assert.deepEqual(await find(withMarks), await find(plain));
    }
  });

  await check('WEB-04', 'Nút xem trước và lưu mẫu nằm trong màn hình 768 px', async () => {
    const page = await signedIn('an', 768);
    await page.goto('/forms/new');
    for (const name of ['Xem trước', 'Lưu nháp']) {
      const control = button(page, name);
      await control.waitFor();
      await page.evaluate(() => document.fonts.ready);
      assert(await control.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return r.left >= 0 && r.right <= innerWidth &&
          el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }), name);
    }
  });

  await check('WEB-05', 'Mất kết nối khi lưu nháp báo tiếng Việt và giữ dữ liệu', async () => {
    const page = await signedIn('ha', 375);
    await compose(page);
    await page.route('**/api/requests', (r) =>
      r.request().method() === 'POST' ? r.abort() : r.continue(),
    );
    await button(page, 'Lưu bản nháp').click();
    await page.getByText(/Không kết nối được với máy chủ/).first().waitFor();
    assert.doesNotMatch(await page.locator('main').innerText(), /Failed to fetch/);
    assert.equal(await page.locator('#field-tai_san').inputValue(), 'QA-WEB-28');
    assert(await button(page, 'Lưu bản nháp').isDisabled());
  });

  await check('WEB-06', 'Kiểm tra định dạng ngay khi chọn tệp trên điện thoại', async () => {
    const page = await signedIn('ha', 375);
    await compose(page);
    const up = page.locator('main input[type=file]');
    const error = page.getByText(/Chỉ chấp nhận tệp PDF, PNG hoặc JPEG/).first();
    const buffer = Buffer.from('%PDF-1.4\n%%EOF');
    for (const [name, mimeType] of [
      ['ghichu.txt', 'text/plain'], ['anh.pdf', 'image/png'], ['sai.txt', 'application/pdf'],
    ]) {
      await up.setInputFiles({ name, mimeType, buffer });
      await error.waitFor();
      assert.equal(await up.evaluate((x) => x.files.length), 0);
    }
    await up.setInputFiles({ name: 'bienban.PDF', mimeType: 'application/pdf', buffer });
    await error.waitFor({ state: 'hidden' });
    assert.match(await page.locator('.compose-file-control').innerText(), /bienban\.PDF/);
  });

  await check('WEB-07', 'Đăng xuất ở một tab xóa dữ liệu ở tab còn lại', async () => {
    const page = await signedIn('minh');
    const other = await page.context().newPage();
    await other.goto('/people');
    await other.locator('tbody tr').first().waitFor();
    // A background refresh cannot account for the redirect in this test.
    await other.route('**/api/**', (route) => route.abort());
    await page.bringToFront();
    await page.locator('.account-trigger').first().click();
    await page.getByText('Đăng xuất', { exact: true }).first().click();
    await button(page, 'Xác nhận').click();
    await other.waitForURL('**/login', { timeout: 4500 });
    assert.equal(await other.locator('tbody tr').count(), 0);
  });
  assert.equal(results.length, 7);
} finally {
  await browser?.close();
  server?.close();
  server?.closeAllConnections();
  await web.close();
  await writeFile(join(QA_DIR, 'web-results.json'), JSON.stringify(results, null, 2));
}
process.exit(process.exitCode ?? 0);
