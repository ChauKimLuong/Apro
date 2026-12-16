import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const url = process.env.APRO_E2E_FE_URL ?? 'http://127.0.0.1:3010';
const backendUrl = process.env.APRO_E2E_BE_URL ?? 'http://127.0.0.1:3005';
const password = process.env.SEED_PROVISIONING_PASSWORD;
assert(password, 'SEED_PROVISIONING_PASSWORD is required');
for (const address of [url, backendUrl]) {
  assert(['127.0.0.1', 'localhost'].includes(new URL(address).hostname), 'Use a local Apro test stack');
}
const fixtureName = 'Đơn xin nghỉ phép - kiểm thử tích hợp';

async function fixtures() {
  const login = await fetch(backendUrl + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'an@example.test', password }) });
  assert.equal(login.status, 200);
  const cookie = login.headers.getSetCookie()[0].split(';')[0];
  const assignments = await fetch(backendUrl + '/employee-assignments/me', { headers: { cookie } });
  assert.equal(assignments.status, 200);
  const assignment = (await assignments.json()).data.find((item) => item.canAct && item.isPrimary);
  const call = async (path, method, body, expected = 200) => {
    const result = await fetch(backendUrl + path, { method, headers: { cookie, 'Content-Type': 'application/json', 'X-Employee-Assignment-Id': assignment.id }, body: body === undefined ? undefined : JSON.stringify(body) });
    const data = await result.json();
    assert.equal(result.status, expected, method + ' ' + path + ' ' + JSON.stringify(data));
    return data.data;
  };
  const form = await call('/form-templates', 'POST', {
    code: 'FE_E2E_' + Date.now(), name: fixtureName,
    fields: [
      { key: 'leave_from', label: 'Ngày bắt đầu', type: 'DATE', isRequired: true },
      { key: 'leave_until', label: 'Ngày kết thúc', type: 'DATE', isRequired: true },
    ],
    leaveDaysConfig: { startFieldKey: 'leave_from', endFieldKey: 'leave_until', method: 'WEEKDAYS' },
  }, 201);
  await call('/form-templates/drafts/' + form.id + '/publish', 'POST', { expectedVersion: form.version });
  const workflow = await call('/workflows', 'POST', { formTemplateId: form.id, templateVersion: form.version }, 201);
  await call('/workflows/' + workflow.id + '/steps', 'POST', { name: 'Quản lý trực tiếp duyệt', mode: 'ALL', approverRules: [{ type: 'DIRECT_MANAGER' }] }, 201);
  await call('/workflows/' + workflow.id + '/activate', 'PATCH');
  const employees = await call('/employees', 'GET');
  const dung = employees.find((item) => item.email === 'dung@example.test');
  assert(dung, 'Dũng account is seeded');
  const details = await call('/employees/' + dung.id, 'GET');
  const options = await fetch(backendUrl + '/employee-assignments/options', {
    headers: { cookie, 'X-Employee-Assignment-Id': assignment.id },
  });
  assert.equal(options.status, 200);
  const { organizationalUnits, positions } = await options.json();
  const primary = details.assignments.find((item) => item.isPrimary && item.canAct);
  const alternateUnit = organizationalUnits.find((item) => item.name === 'Khối Công nghệ');
  const alternatePosition = positions.find((item) => item.type === 'STAFF') ?? positions.find((item) => item.name === 'Nhân viên') ?? positions[0];
  assert(primary && alternateUnit && alternatePosition);
  const existing = details.assignments.find((item) =>
    item.canAct && !item.isPrimary && item.organizationalUnit.id === alternateUnit.id && item.position.id === alternatePosition.id,
  );
  const alternate = existing ?? await call('/employee-assignments/concurrent', 'POST', {
    userId: details.userId ?? dung.id, organizationalUnitId: alternateUnit.id, positionId: alternatePosition.id,
  }, 201);
  await call('/auth/logout', 'POST');
  return { fixture: form.id, primaryId: primary.id, alternateId: alternate.id };
}
const { fixture, primaryId, alternateId } = await fixtures();
const pathOf = (response) => new URL(response.url()).pathname;
const requestTo = (method, path) => (response) => pathOf(response) === '/api' + path && response.request().method() === method;
const browser = await chromium.launch({
  executablePath: process.env.APRO_E2E_CHROME ?? (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/usr/bin/chromium'),
  headless: true,
});
const contexts = await Promise.all(['ha', 'dung'].map(() => browser.newContext({ viewport: { width: 1440, height: 1000 } })));
const [ha, dung] = await Promise.all(contexts.map((context) => context.newPage()));
for (const [person, page] of [['ha', ha], ['dung', dung]]) {
  page.setDefaultTimeout(18000);
  page.on('pageerror', (error) => console.log(person, 'page error', error.message));
  page.on('response', (response) => {
    if (pathOf(response).startsWith('/api/')) console.log(person, response.request().method(), pathOf(response), response.status());
  });
}
async function login(page, email) {
  await page.goto(url + '/login');
  await page.getByLabel('Email công việc').fill(email);
  await page.getByPlaceholder('Nhập mật khẩu').fill(password);
  const baseline = page.waitForResponse(requestTo('GET', '/notifications'));
  await page.locator('form.auth-form').getByRole('button', { name: 'Đăng nhập' }).click();
  await page.waitForURL('**/dashboard');
  const response = await baseline;
  assert.equal(response.status(), 200);
  return await page.context().cookies(url);
}
async function date(page, field, day) {
  const trigger = page.locator('#field-' + field);
  await trigger.click();
  const popup = page.locator('.date-picker-popover:popover-open').or(page.locator('[popover]:popover-open').filter({ has: page.getByRole('group', { name: 'Ngày trong tháng' }) }));
  await popup.first().getByRole('button', { name: new RegExp('(^|\\D)0?' + day + ' tháng 12,? 2026') }).click();
}
async function jsonFrom(page, path) {
  return page.evaluate(async (pathname) => {
    const response = await fetch('/api' + pathname, { headers: { 'X-Employee-Assignment-Id': sessionStorage.getItem('apro:assignment') } });
    return { status: response.status, body: await response.json() };
  }, path);
}

try {
  assert.equal((await fetch(url + '/api/auth/me')).status, 401);
  const [haCookies, dungCookies] = await Promise.all([login(ha, 'ha@example.test'), login(dung, 'dung@example.test')]);
  const haSession = haCookies.find((cookie) => cookie.name === 'apro_session');
  const dungSession = dungCookies.find((cookie) => cookie.name === 'apro_session');
  assert(haSession?.httpOnly && dungSession?.httpOnly && haSession.value !== dungSession.value);
  console.log('Two distinct HttpOnly sessions');

  await dung.getByRole('button', { name: /^Thông báo(,|$)/ }).click();
  await dung.getByRole('heading', { name: 'Thông báo' }).waitFor();
  await dung.evaluate(() => {
    window.observedToasts = new Set();
    window.toastAppearances = 0;
    new MutationObserver(() => {
      const current = document.querySelector('[data-notification-id]');
      if (current && !window.observedToasts.has(current)) {
        window.observedToasts.add(current);
        window.toastAppearances++;
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
  await ha.goto(url + '/requests/new?template=' + fixture);
  await ha.getByRole('heading', { name: 'Đơn xin nghỉ phép - kiểm thử tích hợp' }).waitFor();
  await date(ha, 'leave_from', 4);
  await date(ha, 'leave_until', 8);
  await ha.getByText('3 ngày làm việc', { exact: true }).waitFor();
  await ha.getByRole('button', { name: 'Gửi phê duyệt', exact: true }).click();
  const submission = ha.waitForResponse(requestTo('POST', '/requests/submit'));
  await ha.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  const submitted = await submission;
  const submissionBody = await submitted.json();
  assert.equal(submitted.status(), 201, JSON.stringify(submissionBody));
  const requestId = submissionBody.request.id;

  const toast = dung.getByRole('complementary', { name: 'Thông báo duyệt mới' });
  await toast.waitFor({ timeout: 12000 });
  const notificationId = await toast.getAttribute('data-notification-id');
  const notices = await jsonFrom(dung, '/notifications');
  const notification = notices.body.data.find((item) => item.id === notificationId);
  assert.equal(notification.requestId, requestId);
  const taskId = notification.approvalTaskId;
  const before = await jsonFrom(dung, '/approval-tasks/inbox');
  assert(before.body.data.some((task) => task.taskId === taskId && task.requestId === requestId));
  const read = dung.waitForResponse(requestTo('PATCH', '/notifications/' + notificationId + '/read'));
  await toast.getByRole('button', { name: 'Xem nhiệm vụ' }).click();
  assert.equal((await read).status(), 200);
  await dung.waitForURL('**/inbox/' + taskId);
  await dung.getByText('3 ngày làm việc', { exact: true }).waitFor();
  await dung.getByRole('button', { name: 'Phê duyệt bước này', exact: true }).click();
  const approved = dung.waitForResponse(requestTo('POST', '/approval-tasks/' + taskId + '/approve'));
  await dung.getByRole('button', { name: 'Xác nhận phê duyệt', exact: true }).click();
  const decision = await approved;
  assert.equal(decision.status(), 200);
  assert.equal((await decision.json()).task.status, 'APPROVED');
  await dung.waitForTimeout(10500);
  assert.equal(await dung.evaluate(() => window.toastAppearances), 1);
  const after = await jsonFrom(dung, '/approval-tasks/inbox');
  assert(!after.body.data.some((task) => task.taskId === taskId));
  await dung.getByRole('link', { name: 'Hộp phê duyệt', exact: true }).first().click();
  await dung.waitForURL('**/inbox');
  assert.equal(await dung.locator('a[href*="' + taskId + '"]').count(), 0);
  await ha.goto(url + '/requests/' + requestId);
  await ha.getByText('3 ngày làm việc', { exact: true }).waitFor();
  await ha.getByRole('tab', { name: 'Tiến trình duyệt', exact: true }).click();
  const progress = ha.getByRole('heading', { name: 'Tiến trình phê duyệt' });
  await progress.waitFor();
  await ha.locator('.workflow-task-item').filter({ hasText: 'Dũng' }).waitFor();
  const final = await jsonFrom(ha, '/requests/' + requestId + '/submitted');
  assert.equal(final.body.request.status, 'APPROVED');
  const resultNotice = await jsonFrom(ha, '/notifications');
  assert(resultNotice.body.data.some((item) => item.type === 'REQUEST_APPROVED' && item.requestId === requestId));
  assert.equal((await dung.evaluate(() => fetch('/api/approval-tasks/inbox').then((r) => r.status))), 400);
  const marked = await (await read).json();
  const reread = await dung.evaluate(async (id) => {
    const response = await fetch('/api/notifications/' + id + '/read', { method: 'PATCH', headers: { 'X-Employee-Assignment-Id': sessionStorage.getItem('apro:assignment') } });
    return (await response.json()).data.readAt;
  }, notificationId);
  assert.equal(reread, marked.data.readAt);
  assert.equal(await dung.evaluate(() => sessionStorage.getItem('apro:assignment')), primaryId);
  await dung.getByRole('button', { name: /^Menu tài khoản của/ }).click();
  await dung.getByRole('menuitem', { name: 'Hồ sơ cá nhân' }).click();
  await dung.getByLabel('Phân công muốn chuyển').selectOption(alternateId);
  const newAssignment = dung.waitForResponse((response) =>
    requestTo('GET', '/notifications')(response) && response.request().headers()['x-employee-assignment-id'] === alternateId,
  );
  await dung.getByRole('button', { name: 'Chuyển phân công', exact: true }).click();
  assert.equal((await newAssignment).status(), 200);
  assert.equal(new URL(dung.url()).pathname, '/profile');
  assert(!((await jsonFrom(dung, '/notifications')).body.data.some((item) => item.id === notificationId)));
  assert([403, 404].includes((await jsonFrom(dung, '/approval-tasks/' + taskId)).status));

  const chiContext = await browser.newContext();
  const chi = await chiContext.newPage();
  await login(chi, 'chi@example.test');
  assert([403, 404].includes((await jsonFrom(chi, '/approval-tasks/' + taskId)).status));
  const denied = await chi.evaluate(async (task) => {
    const result = await fetch('/api/approval-tasks/' + task + '/approve', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Employee-Assignment-Id': sessionStorage.getItem('apro:assignment') },
      body: '{}',
    });
    return result.status;
  }, taskId);
  assert([403, 404].includes(denied));
  await chiContext.clearCookies();
  assert.equal((await jsonFrom(chi, '/approval-tasks/' + taskId)).status, 401);
  await chiContext.close();

  await ha.goto(url + '/requests/new?template=' + fixture);
  await ha.getByRole('heading', { name: fixtureName.toLocaleUpperCase('vi') }).waitFor();
  await date(ha, 'leave_from', 8);
  await date(ha, 'leave_until', 4);
  await ha.getByRole('button', { name: 'Gửi phê duyệt', exact: true }).click();
  await ha.locator('#error-leave_until').waitFor();
  await date(ha, 'leave_from', 4);
  await date(ha, 'leave_until', 8);
  const saved = ha.waitForResponse(requestTo('POST', '/requests'));
  await ha.getByRole('button', { name: 'Lưu bản nháp', exact: true }).click();
  const draft = await saved;
  assert.equal(draft.status(), 201);
  const draftId = (await draft.json()).request.id;
  await ha.waitForURL('**/requests/' + draftId);
  await ha.getByRole('button', { name: 'Tiếp tục soạn' }).click();
  const pdf = Buffer.from('%PDF-1.4\n% Apro browser fixture\n%%EOF\n');
  await ha.locator('input[type="file"]').setInputFiles({ name: 'lich-nghi.pdf', mimeType: 'application/pdf', buffer: pdf });
  const uploaded = ha.waitForResponse(requestTo('POST', '/requests/' + draftId + '/attachments'));
  const draftSubmission = ha.waitForResponse(requestTo('POST', '/requests/' + draftId + '/submit'));
  await ha.getByRole('button', { name: 'Gửi phê duyệt', exact: true }).click();
  await ha.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  assert.equal((await uploaded).status(), 201);
  assert.equal((await draftSubmission).status(), 200);
  await ha.getByRole('tab', { name: 'Tệp đính kèm (1)', exact: true }).click();
  const downloaded = ha.waitForEvent('download');
  await ha.getByRole('button', { name: 'lich-nghi.pdf', exact: true }).click();
  assert.equal((await downloaded).suggestedFilename(), 'lich-nghi.pdf');
  await dung.getByRole('button', {name:/^Menu tài khoản của/}).click();
  await dung.getByRole('menuitem', {name:'Hồ sơ cá nhân'}).click();
  await dung.getByLabel('Phân công muốn chuyển').selectOption(primaryId);
  const restored = dung.waitForResponse(response=>requestTo('GET','/notifications')(response) &&
    response.request().headers()['x-employee-assignment-id']===primaryId);
  await dung.getByRole('button', {name:'Chuyển phân công',exact:true}).click();
  await restored;
  const inbox = await jsonFrom(dung, '/approval-tasks/inbox');
  const revisionTask = inbox.body.data.find(task => task.requestId === draftId);
  assert(revisionTask);
  await dung.goto(url + '/inbox/' + revisionTask.taskId);
  await dung.getByRole('button',{name:'Trả để bổ sung',exact:true}).click();
  const reason='Bổ sung ngày kết thúc chuyến đi';
  await dung.getByRole('dialog').locator('textarea').fill(reason);
  const returned=dung.waitForResponse(requestTo('POST','/approval-tasks/'+revisionTask.taskId+'/request-revision'));
  await dung.getByRole('button',{name:'Xác nhận trả bổ sung'}).click();
  assert.equal((await returned).status(),200);
  await ha.goto(url+'/requests/'+draftId);
  await ha.locator('.request-detail-summary').getByText(reason).waitFor();
  await ha.getByRole('tab',{name:'Tiến trình duyệt'}).click();
  await ha.locator('.workflow-progress').getByText(/Vòng 1/).first().waitFor();
  await ha.getByRole('button',{name:'Bổ sung và gửi lại'}).click();
  await ha.locator('.request-compose-returned').getByText(reason).waitFor();
  await date(ha, 'leave_until', 9);
  const second=ha.waitForResponse(requestTo('POST','/requests/'+draftId+'/submit'));
  await ha.getByRole('button',{name:'Gửi lại phê duyệt'}).click();
  await ha.getByRole('button',{name:'Xác nhận',exact:true}).click();
  assert.equal((await second).status(),200);
  const history=await jsonFrom(ha,'/requests/'+draftId+'/progress');
  assert.equal(history.body.currentRound,2);
  assert.equal(history.body.rounds.length,2);
  console.log('PASS revision and resubmission, two rounds');
  console.log('PASS', JSON.stringify({ requestId, taskId, notificationId, toasts: 1, status: final.body.request.status }));
} catch (error) {
  for (const [name, page] of [['ha', ha], ['dung', dung]]) {
    console.log(name, page.url(), (await page.locator('body').innerText()).slice(0, 1200));
  }
  throw error;
} finally {
  await browser.close();
}
