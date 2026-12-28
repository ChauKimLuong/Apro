import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
const browser = await chromium.launch({ channel: 'chrome' });
const errors = [];
try {
  const p = await browser.newPage({
    baseURL: 'http://127.0.0.1:3130',
    locale: 'vi-VN',
    viewport: { width: Number(process.env.WIDTH) || 1366, height: process.env.WIDTH ? 1080 : 768 },
  });
  p.setDefaultTimeout(6500);
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('response', (r) => {
    if (r.status() >= 400 && !r.url().includes('auth/me'))
      console.log(r.status(), r.url().slice(-70));
  });
  const btn = (name) => p.getByRole('button', { name, exact: true });
  async function shot(key) {
    await p.waitForTimeout(550);
    await p.screenshot({ path: tmpdir() + '/usage-' + key + '.png' });
    console.log(
      key,
      await p.evaluate(() => [
        document.body.scrollWidth,
        innerWidth,
        document.querySelector('main')?.innerText.slice(0, 66),
      ]),
    );
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await p.goto('/login', { waitUntil: 'networkidle' });
  await p.getByLabel('Email công việc').fill('an@example.test');
  await p.getByPlaceholder('Nhập mật khẩu').fill(process.env.SEED_PROVISIONING_PASSWORD);
  await btn('Đăng nhập').click();
  await p.waitForURL('**/dashboard');
  for (const route of ['form-stats', 'ai-admin', 'organization', 'requests/new']) {
    await p.goto('/' + route, { waitUntil: 'networkidle' });
    await shot(route.split('/')[0]);
    if (route === 'form-stats') {
      assert((await p.locator('tbody tr').count()) > 0);
      const dl = p.waitForEvent('download');
      await btn('Xuất CSV').click();
      assert.equal(await (await dl).failure(), null);
      await p.getByRole('link', { name: /Tra cứu yêu cầu dùng mẫu/ }).first().click();
      await p.waitForURL('**/request-lookup?**');
    }
    if (route === 'ai-admin') {
      for (const t of ['Cấu hình', 'Hạn mức riêng', 'Nhật ký']) {
        await btn(t).click();
        await shot(t);
      }
      await btn('Cấu hình').click();
      const field = p.getByLabel('Lượt tối đa', { exact: true });
      const original = await field.inputValue();
      for (const val of [String(Number(original) + 1), original]) {
        await field.fill(val);
        await btn('Lưu cấu hình').click();
        await p.getByText('Đã lưu cấu hình AI.').waitFor();
        await p.waitForLoadState('networkidle');
      }
    }
    if (route === 'organization') {
      await btn('Sơ đồ tổ chức').click();
      await shot('chart');
      const nodes = p.locator('.org-open');
      const count = await nodes.count();
      assert(count > 1);
      await btn('Thu gọn tất cả').click();
      await p.waitForTimeout(250);
      assert((await nodes.count()) < count);
      await btn('Mở rộng tất cả').click();
      await btn('Toàn màn hình').click();
      await shot('large');
      let search = p.getByPlaceholder('Tìm đơn vị…');
      await search.fill('cong');
      await search.press('Enter');
      await p.locator('.org-area aside').waitFor();
      await shot('detail');
      await btn('Đóng').click();
      await btn('Thoát toàn màn hình').click();
    }
    if (route === 'requests/new') {
      const sort = p.getByLabel('Sắp xếp biểu mẫu', {exact:true});
      assert.equal(await sort.inputValue(), 'popular');
      await sort.selectOption('asc');
      const pin = p.locator('.pin-action[aria-pressed=false]').last();
      const label = await pin.getAttribute('aria-label');
      await pin.click();
      const unpin = btn(label.replace('Ghim ', 'Bỏ ghim '));
      await unpin.waitFor();
      await p.reload({ waitUntil: 'networkidle' });
      await unpin.click();
      await unpin.waitFor({ state: 'hidden' });
      await shot('pinned');
      await sort.selectOption('desc');
      await sort.selectOption('updated');
    }
  }
  assert.deepEqual(errors, []);
  console.log('PASS');
} finally {
  await browser.close();
}
