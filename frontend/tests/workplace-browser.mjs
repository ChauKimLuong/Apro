import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
const b = await chromium.launch({ channel: 'chrome' });
const errors = [];
try {
  for (const account of (process.env.ACCOUNTS || 'an,ha,dung').split(',')) {
    const width = Number(process.env.WIDTH) || 1366;
    const p = await b.newPage({
      baseURL: 'http://127.0.0.1:3130',
      viewport: { width, height: width > 1500 ? 1080 : 768 },
      locale: 'vi-VN',
    });
    p.setDefaultTimeout(6500);
    const btn = (name) => p.getByRole('button', { name, exact: true });
    p.on('pageerror', (e) => errors.push(e.message.slice(0, 140)));
    p.on('response', (r) => {
      if (r.status() >= 400 && !r.url().includes('auth/me'))
        errors.push(r.status() + ' ' + r.url().split('?')[0].slice(-68));
    });
    await p.goto('/login', { waitUntil: 'networkidle' });
    await p
      .getByText(/KIỂM THỬ QA/)
      .first()
      .waitFor();
    await p.getByLabel('Email công việc').fill(account + '@example.test');
    await p.getByPlaceholder('Nhập mật khẩu').fill(process.env.SEED_PROVISIONING_PASSWORD);
    await btn('Đăng nhập').click();
    await p.waitForURL('**/dashboard');
    await p.waitForTimeout(900);
    const routes =
      account === 'an'
        ? 'profile settings notifications people forms requests/new dashboard requests inbox delegations metrics workflows organization roles ai-admin form-stats audit forms/new help'
        : 'profile settings notifications requests/new dashboard requests help' +
          (account === 'dung' ? ' inbox delegations' : '');
    for (const route of (process.env.ROUTES || routes).split(' ')) {
      try {
        await p.goto('/' + route, { waitUntil: 'networkidle', timeout: 16000 });
        const check = async () =>
          assert(
            await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
            'overflow',
          );
        await check();
        assert.equal(new URL(p.url()).pathname, '/' + route);
        const main = await p.locator('main').innerText();
        assert(main.trim().length > 3 && !main.includes('Application error'));
        if (route === 'profile' && account === 'an' && width === 1366) {
          await btn('Đổi ảnh đại diện').click();
          const file = p.locator('input[type=file]').first();
          await file.setInputFiles({
            name: 'test.png',
            mimeType: 'image/png',
            buffer: await p.screenshot({ clip: { x: 1, y: 1, width: 180, height: 150 } }),
          });
          await p.locator('canvas').first().waitFor();
          await p.locator('input[type=range]').first().fill('1.5');
          await btn('Lưu ảnh').click();
          await p.locator('.avatar-edit img').waitFor();
          await p.reload({ waitUntil: 'networkidle' });
          await p.locator('.avatar-edit img').waitFor();
          if (process.env.REMOVE_PHOTO) {
            await btn('Đổi ảnh đại diện').click();
            await btn('Gỡ ảnh').click();
            await btn('Xác nhận').click();
            await p.locator('.avatar-edit img').waitFor({ state: 'detached' });
          }
        }
        if (route === 'settings') {
          await p.locator('#settings-tab-security').click();
          await p.getByText('Đang dùng', { exact: true }).first().waitFor();
          if (account === 'an') {
            await p.getByText('Quản trị lịch làm việc và tệp đính kèm').click();
            await btn('Lưu chính sách').waitFor();
          } else assert.equal(await btn('Lưu chính sách').count(), 0);
        }
        if (route === 'notifications') {
          await p.getByText('Tùy chọn thông báo nổi').click();
          await btn('Lưu tùy chọn').waitFor();
        }
        if (route === 'people') {
          await btn('Excel').first().click();
          const [d] = await Promise.all([
            p.waitForEvent('download'),
            btn('Tải mẫu nhập và danh mục').click(),
          ]);
          assert.equal(await d.failure(), null);
        }
        if (route === 'forms') {
          const filter = p.locator('select').filter({ has: p.locator('option[value=MISSING]') });
          if (await filter.count()) {
            await filter.first().selectOption('MISSING');
            await p.waitForURL(/status=MISSING/);
          }
        }
        await check();
        console.log(account, width, route, 'OK');
      } catch (e) {
        console.log('FAIL', account, route, e.message.slice(0, 180));
        errors.push(account + ' ' + route);
        await p.screenshot({
          path: tmpdir() + '/ap-' + account + '-' + route.replace('/', '-') + '.png',
        });
      }
    }
    await p.close();
  }
  console.log('errors', errors);
  assert.equal(errors.length, 0);
} finally {
  await b.close();
}
