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
          if (account === 'an') {
            await p.goto('/organization');
            await btn('Lịch và lưu trữ').click();
            const usage = p.getByRole('table', {name:'Tệp đính kèm theo đơn vị'});
            await usage.getByRole('columnheader', {name:'Tiết kiệm'}).waitFor();
            await usage.locator('tbody tr').first().waitFor();
            assert.doesNotMatch(await usage.innerText(), /NaN|undefined/);
            const save = btn('Lưu chính sách');
            await save.waitFor();
            await p.locator('input[name=start]').fill('28');
            assert(await save.isDisabled());
            await p.locator('input[name=start]').fill('8');
            await p.locator('input[name=end]').fill('7');
            assert(await save.isDisabled());
            await p.locator('input[name=end]').fill('17');
            assert(await save.isEnabled());
            await p.locator('#holidays').click();
            await p.locator('.date-picker-days:visible button').first().waitFor();
            await p.keyboard.press('Escape');
          } else assert.equal(await btn('Lưu chính sách').count(), 0);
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
            btn('Tải mẫu nhập và danh mục').click(),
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
          const input = p.locator('#quota-term');
          await input.fill('zzzz-khong-ton-tai');
          await p.getByText(/Không tìm thấy nhân viên/).waitFor();
          await input.fill('an');
          await input.press('ArrowDown');
          await p.locator('#quota-options [aria-selected=true]').waitFor();
          await input.press('Enter');
          assert(await btn('Lưu cấu hình').isEnabled());
          await p.locator('#quota-until-0').click();
          await p.locator('.date-picker-days:visible button').nth(20).click();
          assert.match(await p.locator('#quota-until-0').innerText(), /\d{2}\/\d{2}\/\d{4}/);

          await btn('Hủy thay đổi').click();
        }
        if (route === 'form-stats') {
          await p.locator('#stats-start').click();
          await p.locator('.date-picker-days:visible button').nth(17).click();
          await p.locator('#stats-end').click();
          await p.locator('.date-picker-days:visible button').nth(9).click();
          await p.getByText(/Ngày kết thúc phải/).waitFor();
          await btn('Đặt lại').click();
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
