import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { createRequire } from "node:module";

export default async function measure(page, m) {
  assert.equal(process.env.QA_KPI02, "1");
  const samples = [];
  const file = join(process.env.QA_DIR, "kpi02.json");
  const browser = page.context().browser().version();
  const playwright = createRequire(import.meta.url)(
    "playwright-core/package.json",
  ).version;
  const list = page.url();
  for (const values of m.inputs) {
    if (samples.length)
      await page.goto(list, { waitUntil: "domcontentloaded" });
    const start = page.locator('main a[href="/requests/new"]').first();
    await start.waitFor();
    const started = new Date().toISOString();
    const t = performance.now();
    await start.click();
    await page.waitForURL("**/requests/new");
    await page.locator("article.request-template-card").first().waitFor();
    await page.getByPlaceholder(/Tìm theo tên đơn/).fill("mua sắm");
    await page
      .getByRole("button", { name: /Tạo yêu cầu từ mẫu Đề nghị mua sắm thiết bị/i })
      .click();
    for (const [key, value] of Object.entries(values))
      await page.locator("#field-" + key).fill(String(value));
    const filledMs = performance.now() - t;
    await page
      .getByRole("button", { name: "Gửi phê duyệt", exact: true })
      .click();
    const [res] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.request().method() === "POST" &&
          new URL(r.url()).pathname.endsWith("/requests/submit"),
      ),
      page.getByRole("button", { name: "Xác nhận", exact: true }).click(),
    ]);
    assert(res.ok(), "HTTP " + res.status());
    const responseMs = performance.now() - t;
    await page.waitForURL(/\/requests\/[a-f0-9-]{36}$/i);
    await page
      .locator(".request-detail-status")
      .filter({ hasText: /chờ phê duyệt|đang chờ duyệt/i })
      .waitFor();
    const ms = performance.now() - t;
    const ended = new Date().toISOString();
    const id = new URL(page.url()).pathname.split("/").pop();
    assert((await res.text()).includes(id));
    const n = samples.length + 1;
    const image = "sample-" + n + ".png";
    await page.screenshot({
      path: process.env.QA_DIR + "/" + image,
      style: "nextjs-portal{display:none!important}",
    });
    samples.push({
      n,
      values,
      id,
      started,
      ended,
      filledMs,
      responseMs,
      ms,
      http: res.status(),
      image,
    });
    writeFileSync(
      file,
      JSON.stringify({ browser, playwright, samples }, null, 2),
    );
  }
}
