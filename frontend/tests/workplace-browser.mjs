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
    p.setDefaultTimeout(10000);
    const btn = (name) => p.getByRole('button', { name, exact: true });
    p.on('pageerror', (e) => errors.push(e.message.slice(0, 140)));
    p.on('response', (r) => {
      if (r.status() >= 400 && !r.url().includes('auth/me'))
        errors.push(r.status() + ' ' + r.url().split('?')[0].slice(-68));
    });
    await p.goto('/login', { waitUntil: 'networkidle' });
    await p
      .getByLabel('Email công việc')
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
          const zoom = p.locator('input[type=range]').first();
          await zoom.fill('1.5');
          const canvas = p.locator('.photo-editor canvas');
          const box = await canvas.boundingBox();
          await p.mouse.move(box.x + 70, box.y + 70);
          await p.mouse.down();
          await p.mouse.move(box.x + 85, box.y + 70);
          await p.mouse.up();
          await p.getByRole('button',{name:'Căn chỉnh bằng bàn phím'}).click();
          assert.notEqual(await p.locator('.crop-row input').nth(1).inputValue(), '0');
          await btn('Đặt lại').click();
          assert.equal(await zoom.inputValue(), '1');
          await zoom.fill('1.5');
          await btn('Lưu ảnh').click();
          await p.locator('.avatar-edit img').evaluate((img) => img.decode());
          await p.reload({ waitUntil: 'networkidle' });
          await p.locator('.avatar-edit img').evaluate((img) => img.decode());
          if (process.env.REMOVE_PHOTO) {
            await btn('Đổi ảnh đại diện').click();
            await btn('Gỡ ảnh').click();
            await btn('Xác nhận').click();
            await p.locator('.avatar-edit img').waitFor({ state: 'detached' });
          }
        }
        if (route === 'settings') {
          await p.locator('#settings-tab-sessions').click();
          await p.getByText('Đang dùng', { exact: true }).first().waitFor();
          assert.equal(await p.locator('#settings-tab-workplace').count(), 0);
        }
        if (route === 'notifications') {
          await p.getByText('Tùy chọn thông báo nổi').click();
          await btn('Lưu tùy chọn').waitFor();
          await p.locator('.notice-choices input[name=type]').first().click();
          await p.locator('.notice-choices').getByText('Hủy',{exact:true}).click();
          await p.locator('.notice-choices').waitFor({state:'hidden'});
        }
        if (route === 'people') {
          await btn('Excel').first().click();
          const [d] = await Promise.all([
            p.waitForEvent('download'),
            btn('Tải mẫu nhập Excel').click(),
          ]);
          assert.equal(await d.failure(), null);
        }
        if (route === 'organization') {
          await p.getByText('Sơ đồ tổ chức', { exact: true }).click();
          await p.locator('.org-open').first().click();
          await p.locator('.org-area aside').waitFor();
          await p.locator('.org-area aside button').first().click();
          await p.locator('.org-fold[aria-expanded=true]').first().click();
          await p.locator('.org-fold[aria-expanded=false]').first().click();
          await btn('Lưu trữ tệp').click();
          const usage = p.getByRole('table', {name:'Dung lượng theo đơn vị'});
          await usage.getByRole('columnheader', {name:'Tiết kiệm'}).waitFor();
          await usage.locator('tbody tr').first().waitFor();
          assert.doesNotMatch(await usage.innerText(), /NaN|undefined/);
          await btn('Lưu chính sách').waitFor();
          await btn('Lịch làm việc').click();
          const start = p.locator('select[name=start]');
          const end = p.locator('select[name=end]');
          await start.waitFor();
          assert.equal(await start.locator('option[value="28"]').count(), 0);
          await start.selectOption('8');
          await end.selectOption('7');
          await btn('Lưu lịch làm việc').click();
          await p.getByText('Giờ kết thúc phải sau giờ bắt đầu.').waitFor();
          await end.selectOption('17');
          assert.equal(await end.getAttribute('aria-invalid'), null);
          await p.locator('#workplace-exception-date').click();
          await p.locator('.date-picker-days:visible button').first().waitFor();
          await p.keyboard.press('Escape');
        }
        if (route === 'dashboard' && account === 'an') {
          for (const status of ['PENDING', 'BLOCKED']) {
            const link = p.locator('main a[href="/requests?status=' + status + '"]');
            const total = Number(await link.locator('b').innerText());
            await link.click();
            const count = p.locator('.requests-count').filter({ hasText: /\d/ });
            assert.equal(parseInt(await count.innerText()), total);
            await p.goto('/dashboard', { waitUntil: 'networkidle' });
          }
        }
        if (['ai-admin', 'form-stats'].includes(route)) {
          assert(await p.locator('main .page-heading').evaluate(el =>
            el.getBoundingClientRect().height <= 1 && getComputedStyle(el).position === 'absolute'
          ), 'Page title occupies a second row');
        }
        if (route === 'help' && account === 'an') {
          const search = p.getByRole('searchbox', {name:'Tìm hướng dẫn'});
          for (const query of ['token', 'hạn mức', 'lưu trữ']) {
            await search.fill(query);
            await p.locator('.help-guide-list summary').first().waitFor();
          }
        }
        if (route === 'ai-admin') {
          await btn('Hạn mức riêng').click();
          await btn('Thêm hạn mức').first().click();
          const editor = p.locator('.ai-quota-editor');
          const input = editor.getByPlaceholder(/Tên, mã nhân/);
          await input.fill('zzzz-khong-ton-tai');
          await editor.getByText(/Không tìm thấy đối tượng/).waitFor();
          await input.fill('an');
          const target = editor.getByRole('radio').first();
          await target.check();
          assert(await target.isChecked());
          assert(await btn('Lưu hạn mức').isEnabled());
          await editor.locator('#quota-expiry').click();
          await p.locator('.date-picker-days:visible button').nth(20).click();
          assert.match(await editor.locator('#quota-expiry').innerText(), /\d{2}\/\d{2}\/\d{4}/);
          await editor.getByRole('button', {name:'Hủy', exact:true}).click();
          await editor.waitFor({state:'hidden'});
        }
        if (route === 'form-stats') {
          // Both pickers must open on the same month, even across a month boundary.
          await btn('Hôm nay').click();
          await btn('Tùy chỉnh').click();
          const range = p.getByRole('form', {name:'Khoảng ngày tùy chỉnh'});
          await range.locator('[id$="-from"]').first().click();
          await p.locator('.date-picker-days:visible button').nth(17).click();
          await range.locator('[id$="-to"]').first().click();
          await p.locator('.date-picker-days:visible button').nth(9).click();
          await btn('Áp dụng').click();
          await range.getByText(/Ngày kết thúc phải/).waitFor();
          await btn('30 ngày').click();
        }
        if (route === 'workflows') {
          assert(
            await p
              .locator('.workflow-catalog-card')
              .evaluateAll(
                (cards) =>
                  cards.length > 0 &&
                  cards.every((c) =>
                    Array.from(c.querySelectorAll('button')).every(
                      (b) => b.getBoundingClientRect().right <= c.getBoundingClientRect().right + 1,
                    ),
                  ),
              ),
          );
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
