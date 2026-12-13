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
    assert(await last.evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight));
    await page.goto('/forms/new');
    const title=page.locator('.studio-title-button span').first();
    await title.waitFor();
    await page.evaluate(()=>document.fonts.ready);
    assert(await title.evaluate(e=>e.scrollWidth<=e.clientWidth),'clipped title');
    await button(/Thu gọn bảng Thành phần/).click();
    await button(/Mở bảng Thành phần/).click();
    await button(/Từ mẫu có sẵn/).click();
    const search=page.getByPlaceholder('Tên hoặc mã biểu mẫu');
    await search.fill('NO_MATCH_TEST_12345');
    await page.getByText('Không tìm thấy mẫu phù hợp').waitFor();
    await search.fill('công tác');
    await page.locator('.studio-reference-grid button').first().waitFor();
    await search.clear();
    await page.keyboard.press('Escape');
    await page.getByRole('tab',{name:'Thiết lập A4'}).click();
    await button('Phóng to tài liệu').click();
    await button('Vừa khung').click();
    await page.goto('/workflows');
    await button(/Tiếp tục sửa nháp/).click();
    await button('Vừa khung').click();
    assert(await page.locator('.wf-overview-step').count()>=2);
    await page.locator('.wf-overview-step').nth(1).click();
    await button('100%').click();
    await page.waitForFunction(()=>{
      const el=document.querySelector('.react-flow__node');
      return el && Math.abs(el.getBoundingClientRect().width - el.offsetWidth)<1;
    });
    await page.goto('/requests');
    await page.locator('tbody tr').filter({hasText:'Tạm dừng xử lý'}).first().locator('a').first().click();
    await page.locator('.document-paper').getByText('Tạm dừng xử lý').first().waitFor();
    const tabs=page.getByRole('tab');
    assert.equal(await tabs.count(),6);
    assert(await page.getByRole('tablist').evaluate(e=>e.scrollWidth<=e.clientWidth));
    for(let i=0;i<6;i++) await tabs.nth(i).click();
    await page.reload();
    await page.getByRole('tab',{name:'Lịch sử',selected:true}).waitFor();
    await page.getByRole('link',{name:'In / Lưu PDF'}).click();
    await page.locator('.document-paper').getByText('Tạm dừng xử lý').first().waitFor();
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
