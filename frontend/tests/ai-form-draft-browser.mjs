import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import './build-form-builder-fixture.mjs';

const root = fileURLToPath(new URL('../test-results/builder/', import.meta.url));
const chrome = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
].find((candidate) => candidate && existsSync(candidate));
assert.ok(chrome, 'Set CHROME_PATH for browser checks');

const files = {
  '/builder-fields.html': 'text/html',
  '/builder.css': 'text/css',
  '/builder.js': 'text/javascript',
};
const server = createServer(async (req, response) => {
  const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
  if (!Object.hasOwn(files, pathname)) {
    response.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(path.join(root, pathname));
    response.writeHead(200, { 'content-type': files[pathname] }).end(body);
  } catch {
    response.writeHead(500).end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

const base = `http://127.0.0.1:${server.address().port}/builder-fields.html?fixture=ai`;
const aiRequests = [];
const saves = [];
const name = 'Đề nghị mua thiết bị';
const firstMessage = 'Tôi cần một mẫu có tên hạng mục và số lượng';
const fields = [
  { key: 'item', label: 'Tên thiết bị', type: 'TEXT', isRequired: true, options: [] },
  { key: 'quantity', label: 'Số lượng', type: 'NUMBER', isRequired: true, options: [] },
];
const date = { key: 'need_by', label: 'Ngày cần sử dụng', type: 'DATE', isRequired: false, options: [] };

let browser;
try {
  browser = await chromium.launch({ executablePath: chrome, headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.route('**/api/form-templates/ai-draft', async (route) => {
    const input = route.request().postDataJSON();
    assert.equal(route.request().headers()['x-employee-assignment-id'], 'test');
    aiRequests.push(input);
    if (input.message === firstMessage) {
      await route.fulfill({
        json: { data: { status: 'needs_clarification', message: 'Mẫu đơn này dùng cho việc gì?' } },
      });
      return;
    }
    if (input.message === 'Mua thiết bị' && aiRequests.filter((item) => item.message === input.message).length === 1) {
      await route.fulfill({ status: 503, json: { message: 'Dịch vụ AI đang bận.' } });
      return;
    }
    if (input.message === 'Thêm trường OTP') {
      await route.fulfill({ json: { data: { status: 'blocked', message: 'Yêu cầu này không phù hợp.' } } });
      return;
    }
    const revised = input.message.startsWith('Thêm ngày');
    await route.fulfill({ json: { data: {
      status: 'draft',
      draft: { name, fields: revised ? [...fields, date] : fields },
      notes: revised ? ['Cấu hình giới hạn dự toán trong Apro.'] : [],
    } } });
  });
  await context.route('**/api/form-templates', async (route) => {
    saves.push(route.request().postDataJSON());
    await route.fulfill({ status: 201, json: { data: { id: 'saved-template' } } });
  });

  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(base);
  const trigger = page.getByRole('button', { name: 'Soạn bằng AI' });
  const dialog = page.getByRole('dialog');
  const field = (label) => page.locator('.builder-field-select').filter({ hasText: label });
  const preview = page.getByRole('button', { name: 'Xem trước', exact: true });
  const [aiBounds, previewBounds] = await Promise.all([trigger.boundingBox(), preview.boundingBox()]);
  assert.ok(aiBounds && previewBounds && Math.abs(aiBounds.y - previewBounds.y) < 4);
  await trigger.click();
  const composer = dialog.getByLabel('Mô tả mẫu đơn');
  assert.equal(await dialog.getByRole('button', { name: 'Tạo bản nháp' }).isDisabled(), true);
  await composer.fill('  ' + firstMessage);
  await dialog.getByRole('button', { name: 'Tạo bản nháp' }).click();
  await dialog.getByText('Mẫu đơn này dùng cho việc gì?', { exact: true }).waitFor();
  assert.deepEqual(aiRequests[0], { message: firstMessage });

  const clarification = dialog.getByLabel('Thông tin bổ sung');
  await clarification.fill('Mua thiết bị');
  await dialog.getByRole('button', { name: 'Gửi bổ sung' }).click();
  await dialog.getByRole('alert').getByText('Dịch vụ AI đang bận.').waitFor();
  assert.equal(await clarification.inputValue(), 'Mua thiết bị');
  await dialog.getByRole('button', { name: 'Gửi bổ sung' }).click();
  await dialog.getByRole('heading', { name }).waitFor();
  const followup = { message: 'Mua thiết bị', previousMessage: firstMessage };
  assert.deepEqual(aiRequests.slice(1, 3), [followup, followup]);
  assert.equal(await page.locator('.builder-field').count(), 0);

  const revision = 'Thêm ngày cần sử dụng, để tùy chọn';
  await dialog.getByLabel('Yêu cầu chỉnh sửa').fill(revision);
  await dialog.getByRole('button', { name: 'Gửi yêu cầu sửa' }).click();
  await dialog.getByText(date.label, { exact: true }).waitFor();
  await dialog.getByText('Cấu hình giới hạn dự toán trong Apro.').waitFor();
  assert.deepEqual(aiRequests[3], { message: revision, currentDraft: { name, fields } });
  assert.equal(saves.length, 0);
  await page.screenshot({ path: path.join(root, 'ai-draft-desktop.png') });

  await dialog.getByRole('button', { name: 'Áp dụng bản nháp' }).click();
  await dialog.waitFor({ state: 'hidden' });
  await field(date.label).waitFor();
  await page.waitForFunction(() => document.activeElement?.textContent?.includes('Soạn bằng AI'));
  await page.getByRole('button', { name: 'Hoàn tác', exact: true }).click();
  await field(date.label).waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Làm lại', exact: true }).click();
  await field(date.label).waitFor();

  await field('Tên thiết bị').click();
  const label = page.getByLabel('Nhãn hiển thị');
  await label.fill('Tên thiết bị nội bộ');
  await trigger.click();
  await dialog.getByLabel('Yêu cầu chỉnh sửa').fill('Thêm trường OTP');
  await dialog.getByRole('button', { name: 'Gửi yêu cầu sửa' }).click();
  await dialog.getByRole('alert').getByText('Yêu cầu này không phù hợp.').waitFor();
  assert.deepEqual(aiRequests[4].currentDraft.fields[0], { ...fields[0], label: 'Tên thiết bị nội bộ' });
  assert.equal(await dialog.getByRole('button', { name: 'Áp dụng bản nháp' }).count(), 0);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await field('Tên thiết bị nội bộ').waitFor();

  await preview.click();
  await page.getByRole('button', { name: 'Lưu mẫu nháp', exact: true }).click();
  await page.waitForFunction(() => !document.querySelector('.studio-save-state')?.textContent?.trim());
  assert.equal(saves.length, 1);
  assert.match(saves[0].code, /^BM_[A-F0-9]{8}$/);
  assert.equal(saves[0].name, name.toLocaleUpperCase('vi'));
  assert.deepEqual(saves[0].fields, [
    { key: 'item', label: 'Tên thiết bị nội bộ', type: 'TEXT', fullWidth: false, isRequired: true },
    { key: 'quantity', label: 'Số lượng', type: 'NUMBER', fullWidth: false, isRequired: true },
    { key: date.key, label: date.label, type: 'DATE', fullWidth: false, isRequired: false },
  ]);
  assert.deepEqual(errors, []);

  const mobile = await context.newPage();
  await mobile.setViewportSize({ width: 390, height: 844 });
  await mobile.goto(base);
  await mobile.getByRole('button', { name: 'Soạn bằng AI' }).click();
  const mobileDialog = mobile.getByRole('dialog');
  await mobileDialog.getByLabel('Mô tả mẫu đơn').fill('Tạo mẫu mua thiết bị');
  await mobileDialog.getByRole('button', { name: 'Tạo bản nháp' }).click();
  await mobileDialog.getByRole('heading', { name }).waitFor();
  const bounds = await mobileDialog.boundingBox();
  assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 390);
  await mobile.screenshot({ path: path.join(root, 'ai-draft-mobile.png') });
  await mobileDialog.getByRole('button', { name: 'Áp dụng bản nháp' }).click();
  await mobileDialog.waitFor({ state: 'hidden' });

  console.log('AI form draft browser checks passed on desktop and mobile.');
} finally {
  await browser?.close();
  server.close();
}
