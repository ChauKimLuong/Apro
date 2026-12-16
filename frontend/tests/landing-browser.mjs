import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';

const baseURL = process.env.APRO_WEB_URL || 'http://localhost:3000';
const browser = await chromium.launch({ channel: 'chrome' });
const errors = [];
try {
  for (const [width, height, path] of [
    [1366, 768, '/'],
    [1920, 1080, '/login'],
    [1093, 614, '/'],
  ]) {
    const page = await browser.newPage({ baseURL, viewport: { width, height }, locale: 'vi-VN' });
    page.setDefaultTimeout(6500);
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(path, { waitUntil: 'networkidle' });
    const submit = page.getByRole('button', { name: 'Đăng nhập', exact: true });
    const bounds = await submit.boundingBox();
    assert(bounds && bounds.y + bounds.height <= height);
    assert(!/approval workspace|apro workspace/i.test(await page.locator('body').innerText()));
    const password = page.getByPlaceholder('Nhập mật khẩu');
    await page.getByLabel('Hiện mật khẩu').click();
    assert.equal(await password.getAttribute('type'), 'text');
    await page.getByLabel('Ẩn mật khẩu').click();
    assert.equal(await password.getAttribute('type'), 'password');
    await page.screenshot({ path: tmpdir() + '/landing-' + width + '.png' });
    await page.getByText('Xem cách Apro hoạt động').click();
    await page.waitForURL('**#quy-trinh');
    const tabs = page.getByRole('tab');
    assert.equal(await tabs.count(), 5);
    for (let i = 0; i < 5; i++) {
      await tabs.nth(i).click();
      await page.locator('#preview img').evaluate((img) => img.decode());
      assert.equal(await tabs.nth(i).getAttribute('aria-selected'), 'true');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (i === 0)
        await page.screenshot({ path: tmpdir() + '/tour-' + width + '.png', fullPage: true });
    }
    await page.keyboard.press('ArrowRight');
    assert.equal(await tabs.first().getAttribute('aria-selected'), 'true');
    for (const summary of await page.locator('summary').all()) await summary.click();
    assert.equal(await page.locator('details[open]').count(), 3);
    await page.getByText('Về đăng nhập').click();
    await submit.click();
    assert(await page.locator('input:invalid').count());
    await page.getByText('Quên mật khẩu?', { exact: true }).click();
    await page.waitForURL('**/forgot-password');
    await page.getByRole('button', { name: 'Gửi mã đặt lại' }).waitFor();
    await page.getByRole('link',{name:'Quay lại đăng nhập'}).click();
    await page.waitForURL('**/login');
    console.log(width, 'PASS', await page.evaluate(() => document.body.scrollHeight));
    if (width === 1366 && process.env.APRO_LOGIN_EMAIL && process.env.SEED_PROVISIONING_PASSWORD) {
      await page.goto('/', { waitUntil: 'networkidle' });
      await page.getByLabel('Email công việc').fill(process.env.APRO_LOGIN_EMAIL);
      await password.fill(process.env.SEED_PROVISIONING_PASSWORD);
      const response = page.waitForResponse((r) => r.url().includes('/auth/login'));
      await submit.click();
      assert.equal((await response).status(), 200);
      await page.waitForURL('**/dashboard');
      for (const route of ['/', '/login']) {
        await page.goto(route);
        await page.waitForURL('**/dashboard');
        await page.getByText('Tổng quan công việc').first().waitFor();
        assert.equal(await page.getByText('Approval Workspace').count(), 0);
      }
      console.log('PASS login and session redirects');
    }
    await page.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
