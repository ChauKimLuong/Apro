import { chromium } from 'playwright-core';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { PrismaClient } = require('./dist/generated/prisma/client.js');
const { PrismaPg } = require('@prisma/adapter-pg');
const connection = new URL(process.env.DATABASE_URL);
assert.equal(connection.pathname, '/apro_ui_qa_1212');
assert(['127.0.0.1', 'localhost'].includes(connection.hostname));
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: connection.href }) });
const base = 'http://127.0.0.1:3130';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ids = {
  ha: '20000000-0000-4000-8000-000000000105',
  dung: '20000000-0000-4000-8000-000000000104',
  minh: '20000000-0000-4000-8000-000000000107',
};
const errors = [];
const button = (page, name) => page.getByRole('button', { name, exact: true }).first();
async function login(account, width) {
  const page = await browser.newPage({
    viewport: { width, height: width === 1366 ? 768 : 1080 },
    locale: 'vi-VN',
  });
  page.setDefaultTimeout(18000);
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto(base + '/login');
  await page
    .getByLabel('Email công việc')
    .first()
    .waitFor();
  await page.getByLabel('Email công việc').fill(account + '@example.test');
  await page.getByPlaceholder('Nhập mật khẩu').fill(process.env.SEED_PROVISIONING_PASSWORD);
  await button(page.locator('form.auth-form'), 'Đăng nhập').click();
  await page.waitForURL('**/dashboard');
  return page;
}
async function post(page, person, path, data) {
  const response = await page.request.post(base + '/api/' + path, {
    data,
    headers: { 'X-Employee-Assignment-Id': ids[person] },
  });
  assert(
    response.ok(),
    path + ' ' + response.status() + ' ' + (response.ok() ? '' : (await response.text()).slice(0, 180)),
  );
  return response.json();
}
let schedule, dung;
try {
  const wf = await db.workflow.findFirstOrThrow({
    where: {
      status: 'ACTIVE',
      templateRevision: { fields: { some: { key: 'so_ngay' } } },
      steps: { some: {
        stepIndex: 1,
        approverRules: { equals: [{ type: 'ASSIGNMENT', assignmentId: ids.dung }] },
      } },
    },
    orderBy: { createdAt: 'desc' },
  });
  const role = await db.systemRole.findUniqueOrThrow({ where: { code: 'REQUESTER' } });
  assert(await db.roleAssignment.findFirst({where: { employeeAssignmentId: ids.minh, systemRoleId: role.id, revokedAt: null }}), "Run seed:requesters before testing");
  const ha = await login('ha', 1366);
  dung = await login('dung', 1920);
  const minh = await login('minh', 1366);
  await dung.goto(base + '/delegations');
  await button(dung, 'Tạo lịch ủy quyền').click();
  await dung.locator('option[value="' + ids.ha + '"]').waitFor({ state: 'attached' });
  await button(dung, 'Hủy').click();
  console.log('PASS deputy listed');
  schedule = await post(dung, 'dung', 'operations/delegations', {
    delegateAssignmentId: ids.ha,
    reason: 'QA delegation',
    startsAt: new Date(Date.now() - 30000).toISOString(),
    endsAt: new Date(Date.now() + 900000).toISOString(),
  });
  const requestId = randomUUID();
  await post(minh, 'minh', 'requests/submit', {
    requestId,
    formTemplateId: wf.formTemplateId,
    templateVersion: wf.templateVersion,
    values: { so_ngay: 1 },
  });
  const task = await db.approvalTask.findFirstOrThrow({
    where: { requestId, delegationId: schedule.id, assigneeAssignmentId: ids.ha },
  });
  await ha.bringToFront();
  await ha.locator('nav a[href="/inbox"]').first().waitFor();
  console.log('PASS inbox visible without personal approval role');
  await ha.goto(base + '/inbox');
  await ha
    .locator('a[href*="' + task.id + '"]')
    .first()
    .waitFor();
  await ha.goto(base + '/inbox/' + task.id);
  await ha
    .getByText(/Bạn đang xử lý thay Dũng/)
    .first()
    .waitFor();
  await button(ha, 'Phê duyệt bước này').click();
  await ha.getByPlaceholder(/Ý kiến dành cho người gửi/).fill('QA duyệt thay');
  await button(ha, 'Xác nhận phê duyệt').click();
  await ha.getByText('Đã phê duyệt bước này.', { exact: true }).first().waitFor();
  console.log('PASS temporary decision');
  for (const [page, path, label] of [
    [ha, '/inbox', 'Lịch sử duyệt thay'],
    [dung, '/delegations', 'Lịch sử ủy quyền'],
  ]) {
    await page.goto(base + path);
    await button(page, label).click();
    await page.getByText('Hà đã duyệt theo ủy quyền của Dũng', { exact: true }).first().waitFor();
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await minh.goto(base + '/requests/' + requestId);
  await minh.getByRole('tab', { name: 'Lịch sử' }).click();
  await minh
    .getByText(/Hà · Theo ủy quyền của Dũng/)
    .first()
    .waitFor();
  await minh.getByText('QA duyệt thay', { exact: true }).filter({ visible: true }).first().waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS history of sender, owner, delegate');
  const another=randomUUID();
  await post(minh,'minh','requests/submit',{requestId:another,formTemplateId:wf.formTemplateId,templateVersion:wf.templateVersion,values:{so_ngay:1}});
  const plan=await post(minh,'minh','workflows/'+wf.formTemplateId+'/preview',{requesterAssignmentId:ids.ha,values:{so_ngay:1}});
  assert.equal(plan.data.duplicate,true);
  const result=await post(dung,'dung','operations/delegations/'+schedule.id+'/revoke',{recall:true});
  assert(result.recalled>=1);
  assert(await db.approvalTask.findFirst({where:{requestId:another,status:'PENDING',assigneeAssignmentId:ids.dung,delegationId:null}}));
  assert(await db.approvalTask.findFirst({where:{requestId,status:'APPROVED',assigneeAssignmentId:ids.ha,delegationId:schedule.id}}));
  for(const eventType of ['REQUEST_SUBMITTED','TASK_TRANSFERRED','TASK_RECALLED'])assert.equal(await db.auditLog.count({where:{requestId:another,eventType}}),1);
  console.log('PASS duplicate detection, submission audit and pending-only recall');
  await button(minh,'Tạo đơn mới từ đơn này').click();
  await minh.waitForURL('**/requests/new?template='+wf.formTemplateId);
  await minh.locator('#field-so_ngay').waitFor();
  assert.equal(await minh.locator('#field-so_ngay').inputValue(),'1');
  console.log('PASS copy previously approved form');
  const second=randomUUID();
  await post(minh,'minh','requests/submit',{requestId:second,formTemplateId:wf.formTemplateId,templateVersion:wf.templateVersion,values:{so_ngay:2}});
  const targets=await db.approvalTask.findMany({where:{requestId:{in:[another,second]},assigneeAssignmentId:ids.dung,status:'PENDING'}});
  assert.equal(targets.length,2);
  await dung.goto(base+'/inbox?search=Minh',{waitUntil:'networkidle'});
  await dung.getByText('Duyệt nhiều đơn',{exact:true}).click();
  const links=await dung.locator('table a.table-title').evaluateAll(nodes=>nodes.map(n=>n.href));
  for(const t of targets){
    const index=links.findIndex(href=>href.includes(t.id));
    assert(index>=0,'Missing QA task in filtered inbox of '+links.length+' entries');
    await dung.locator('table .batch-check input[type=checkbox]').nth(index).check();
  }
  await button(dung,'Duyệt 2 đơn').click();
  const summaries = dung.locator('.batch-review section');
  assert.equal(await summaries.count(),2);
  for (const value of ['1','2']) assert((await summaries.locator('p').allTextContents()).some(text => text.endsWith(' '+value)));
  await button(dung,'Xác nhận').click();
  await dung.waitForTimeout(1200);
  assert.equal(await db.approvalTask.count({where:{id:{in:targets.map(t=>t.id)},status:'APPROVED'}}),2);
  console.log('PASS batch approval of both QA tasks');
} finally {
  try {
    if (schedule)
      await db.approvalDelegation.updateMany({
        where: { id: schedule.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
  } finally {
    await browser.close();
    await db.$disconnect();
  }
}
