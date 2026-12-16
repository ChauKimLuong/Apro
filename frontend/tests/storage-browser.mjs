import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { PrismaClient } = require('./dist/generated/prisma/client.js');
const { PrismaPg } = require('@prisma/adapter-pg');
const connection = new URL(process.env.DATABASE_URL);
assert.equal(connection.hostname, '127.0.0.1');
assert.equal(connection.pathname, '/apro_ui_qa_1212');
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: connection.href }) });
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const approver = '20000000-0000-4000-8000-000000000104';
  const workflow = await db.workflow.findFirstOrThrow({
    where: {
      status: 'ACTIVE',
      templateRevision: { fields: { some: { key: 'so_ngay' } } },
      steps: {
        some: {
          stepIndex: 1,
          approverRules: { equals: [{ type: 'ASSIGNMENT', assignmentId: approver }] },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });
  const p = await browser.newPage({
    baseURL: 'http://127.0.0.1:3130',
    viewport: { width: 1366, height: 768 },
    locale: 'vi-VN',
  });
  p.setDefaultTimeout(12000);
  await p.goto('/login');
  await p.getByLabel('Email công việc').fill('minh@example.test');
  await p.getByPlaceholder('Nhập mật khẩu').fill(process.env.SEED_PROVISIONING_PASSWORD);
  const button = (name) => p.getByRole('button', { name, exact: true });
  await button('Đăng nhập').click();
  await p.waitForURL('**/dashboard');
  await p.goto('/requests/new?template=' + workflow.formTemplateId, { waitUntil: 'networkidle' });
  await p.locator('#field-so_ngay').fill('2');
  const files = p.locator('input[type=file]').first();
  const pdf = {
    name: 'bao-gia.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n' + randomUUID() + '\n%%EOF'),
  };
  await files.setInputFiles({ ...pdf, buffer: Buffer.alloc(2 * 1024 * 1024 + 1) });
  assert.equal(await files.evaluate((e) => e.files.length), 0);
  await files.setInputFiles([pdf, { ...pdf, name: 'ban-sao.pdf' }]);
  await button('Gửi phê duyệt').click();
  const pending = p.waitForResponse(
    (r) => r.url().endsWith('/requests/submit-with-attachments') && r.request().method() === 'POST',
  );
  await button('Xác nhận').click();
  const submitted = await pending;
  assert.equal(submitted.status(), 201);
  const id = (await submitted.json()).request.id;
  await p.waitForURL('**/requests/' + id);
  await p.reload({ waitUntil: 'networkidle' });
  await p.getByRole('tab', { name: 'Tệp đính kèm (2)' }).click();
  for (const name of ['bao-gia.pdf', 'ban-sao.pdf']) {
    const download = p.waitForEvent('download');
    await button(name).click();
    const result = await download;
    assert.equal(result.suggestedFilename(), name);
    assert.deepEqual(await readFile(await result.path()), pdf.buffer);
  }
  const checksum = createHash('sha256').update(pdf.buffer).digest('hex');
  assert.equal(await db.requestAttachment.count({ where: { requestId: id, checksum } }), 2);
  assert.equal(await db.attachmentBlob.count({ where: { checksum } }), 1);
  console.log('PASS size limit, two files, one stored payload, reload and byte-exact downloads');
} finally {
  await browser.close();
  await db.$disconnect();
}
