// Run after desktop-review on the local QA instance with a blocked request fixture.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const baseURL = process.env.APRO_E2E_FE_URL;
assert.equal(baseURL,'http://127.0.0.1:3130');
const browser = await chromium.launch({channel:'chrome'});
try {
  for (const [width,height] of [[1366,768],[1920,1080]]) {
    const page=await browser.newPage({baseURL,viewport:{width,height},locale:'vi-VN'});
    page.setDefaultTimeout(9000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('response',r=>{
      if(r.status()>=400 && r.url().includes('/api/') && !r.url().endsWith('/auth/me'))
        errors.push(r.status()+' '+new URL(r.url()).pathname);
    });
    const button=name=>page.getByRole('button',{name}).first();
    await page.goto('/login');
    await page.getByLabel('Email công việc').fill('an@example.test');
    await page.getByPlaceholder('Nhập mật khẩu').fill(process.env.SEED_PROVISIONING_PASSWORD);
    await page.locator('form.auth-form').getByRole('button',{name:'Đăng nhập'}).click();
    await page.waitForURL('**/dashboard');
    const last=page.locator('nav a[href="/audit"]').first();
    await last.waitFor();
    await last.scrollIntoViewIfNeeded();
    assert(await last.evaluate(e=>{
      const box=e.getBoundingClientRect();
      return box.top>=0 && box.bottom<=innerHeight &&
        e.contains(document.elementFromPoint(box.x+box.width/2, box.y+box.height/2));
    }));
    await page.goto('/settings');
    await page.getByText('Bảo mật',{exact:true}).first().click();
    assert(await page.locator('.account-password-note p').evaluate(e=>e.clientWidth>300 && e.clientHeight<140));
    await page.goto('/organization');
    const collapse=button(/^Thu gọn Công ty/);
    await collapse.waitFor();
    const before=await page.locator('tbody tr').count();
    await collapse.click();
    assert(await page.locator('tbody tr').count()<before);
    await button(/^Mở rộng Công ty/).click();
    assert.equal(await page.locator('tbody tr').count(),before);
    await page.goto('/forms/new');
    const title=page.locator('.studio-title-button span').first();
    await title.waitFor();
    await page.evaluate(()=>document.fonts.ready);
    assert(await title.evaluate(e=>e.scrollWidth<=e.clientWidth),'clipped title');
    await page.locator('.studio-title-button').click();
    const name=page.locator('#studio-form-name');
    await name.fill('đơn nghỉ phép');
    assert.equal(await name.inputValue(),'ĐƠN NGHỈ PHÉP');
    await name.evaluate(e=>e.setSelectionRange(4,4));
    await page.keyboard.insertText('xin ');
    assert.equal(await name.inputValue(),'ĐƠN XIN NGHỈ PHÉP');
    assert.equal(await name.evaluate(e=>e.selectionStart),8);
    assert(await page.locator('#studio-form-code').isHidden());
    await page.keyboard.press('Escape');
    await button(/Thu gọn bảng Thành phần/).click();
    await button(/Mở bảng Thành phần/).click();
    await button(/Từ mẫu có sẵn/).click();
    const search=page.getByPlaceholder('Tìm theo tên đơn');
    await search.fill('NO_MATCH_TEST_12345');
    await page.getByText('Không tìm thấy mẫu phù hợp').waitFor();
    await search.fill('cong tac');
    await page.locator('.studio-reference-grid button').first().waitFor();
    await search.clear();
    await page.keyboard.press('Escape');
    await page.getByRole('tab',{name:'Thiết lập bản in'}).click();
    await button('Phóng to tài liệu').click();
    await button('Vừa khung').click();
    await page.goto('/workflows');
    await button(/Sửa nháp/).click();
    await button('Vừa khung').click();
    assert(await page.locator('.wf-overview-step').count()>=2);
    await page.locator('.wf-overview-step').nth(1).click();
    await button('100%').click();
    await page.waitForFunction(()=>{
      const el=document.querySelector('.react-flow__node');
      return el && Math.abs(el.getBoundingClientRect().width - el.offsetWidth)<1;
    });
    await page.goto('/audit');
    const applied=page.waitForResponse(r=>r.url().includes('/audit-logs?') && r.url().includes('search=cong+tac'));
    await page.getByPlaceholder(/Tìm theo tên đơn/).fill('cong tac');
    const logs=await (await applied).json();
    assert(logs.total>0 && logs.items.every(row=>/công tác/i.test(row.templateName)));
    await page.goto('/requests');
    await page.getByPlaceholder(/Tìm theo tên đơn/).fill('cong tac');
    await page.waitForURL(/search=cong\+tac/);
    await page.locator('tbody .table-title').first().waitFor();
    assert(!/YC-[A-F0-9]{8}/.test(await page.locator('tbody').innerText()));
    await button('Xóa bộ lọc').click();
    await page.locator('tbody tr').filter({hasText:'Tạm dừng xử lý'}).first().locator('a').first().click();
    await page.locator('.document-paper').getByText('Tạm dừng xử lý').first().waitFor();
    const tabs=page.getByRole('tab');
    const expectedTabs = ['Nội dung yêu cầu', 'Tiến trình duyệt', 'Các lần gửi', 'Không có tệp', 'Lịch sử'];
    assert.deepEqual((await tabs.allInnerTexts()).map(text=>text.trim()),expectedTabs);
    assert(await page.getByRole('tablist').evaluate(e=>e.scrollWidth<=e.clientWidth));
    for(const name of expectedTabs) await page.getByRole('tab',{name,exact:true}).click();
    await page.reload();
    await page.getByRole('tab',{name:'Lịch sử',selected:true}).waitFor();
    await page.getByRole('link',{name:'In / Lưu PDF'}).click();
    await page.locator('.document-paper').getByText('Tạm dừng xử lý').first().waitFor();
    assert(!/YC-[A-F0-9]{8}/.test(await page.locator('.document-paper').first().innerText()));
    await page.getByText('Tùy chọn in', {exact:true}).click();
    await page.getByLabel('In số tham chiếu').check();
    await page.locator('.document-reference').getByText(/YC-[A-F0-9]{8}/).first().waitFor();
    await page.goto('/roles');
    await button(/^Danh mục vai trò/).click();
    await button(/^Tạo vai trò/).click();
    await page.getByLabel('Tìm quyền').fill('REQUEST_SUBMIT');
    await page.locator('.role-permission-options input').first().waitFor();
    assert.equal(await page.locator('.role-permission-options input').count(),1);
    await page.keyboard.press('Escape');
    await page.goto('/help?topic=%2Fworkflows#guide-workflows');
    await page.locator('#guide-workflows[open]').waitFor();
    assert.deepEqual(errors,[]);
    console.log(width,'passed navigation, designer, workflow, blocked A4, tabs, permission search and deep links');
    await page.close();
  }
} finally {
  await browser.close();
}
