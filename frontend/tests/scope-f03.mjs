import assert from "node:assert/strict";
import { cpSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join, resolve } from "node:path";
import next from "next";
import { chromium } from "playwright-core";

// Chạy qua npm run test:us08 ở backend. Dùng bản sao riêng để không ghi vào .next đang chạy.
assert.equal(process.env.APRO_ENV, "qa");
assert.match(process.env.APRO_API_URL ?? "", /^http:\/\/127\.0\.0\.1:\d+$/);
assert(process.env.F03_MANAGER_PASSWORD);
const parent = realpathSync(process.cwd());
const dir = mkdtempSync(join(parent, "apro-f03-ui-"));
let browser, web, server;
try {
  for (const entry of [
    "app",
    "components",
    "config",
    "features",
    "lib",
    "public",
    "tsconfig.json",
    "next.config.ts",
    "package.json",
  ]) {
    cpSync(resolve(entry), join(dir, entry), { recursive: true });
  }
  web = next({ dev: true, turbopack: true, dir, hostname: "127.0.0.1" });
  await web.prepare();
  server = createServer(web.getRequestHandler());
  await new Promise((ok, fail) =>
    server.once("error", fail).listen(0, "127.0.0.1", ok),
  );
  const base = "http://127.0.0.1:" + server.address().port;
  browser = await chromium.launch({
    executablePath:
      process.env.APRO_E2E_CHROME ??
      (process.platform === "win32"
        ? "C:/Program Files/Google/Chrome/Application/chrome.exe"
        : "/usr/bin/chromium"),
    headless: true,
  });
  const page = await browser.newPage({
    viewport: { width: 1550, height: 1020 },
  });
  page.setDefaultTimeout(30000);
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === base
      ? route.continue()
      : route.abort(),
  );
  try {
    await page.goto(base + "/login", { waitUntil: "domcontentloaded" });
    await page.locator("#login-email").fill("qa.f03.manager@example.com");
    await page
      .locator("input[type=password]")
      .fill(process.env.F03_MANAGER_PASSWORD);
    await page.locator(".auth-submit").click();
    await page.waitForURL(base + "/dashboard");
    if (process.env.F03_EVIDENCE)
      await page
        .context()
        .tracing.start({ screenshots: true, snapshots: false, sources: false });

    const { task, code, owner, value, step } = JSON.parse(
      process.env.F03_EXPECT,
    );
    const out = process.env.F03_EVIDENCE;
    const capture = async (phase) => {
      if (out)
        await page.screenshot({
          path: join(out, "TC-US-08-01-" + phase + ".png"),
          fullPage: true,
          style: "nextjs-portal{display:none!important}",
        });
    };
    await page.locator('a[href="/inbox"]').first().click();
    await page.waitForURL(/\/inbox(\?|$)/);
    const link = page.locator('a.table-title[href*="' + task + '"]').first();
    await link.waitFor();
    assert.equal(await page.locator(".request-table tbody tr").count(), 1);
    await capture("inbox");
    const popup =
      (await link.getAttribute("target")) === "_blank"
        ? page.waitForEvent("popup")
        : Promise.resolve(page);
    await link.click();
    const detail = await popup;
    detail.setDefaultTimeout(15000);
    const main = detail.locator("main");
    await main.getByText(owner, { exact: false }).first().waitFor();
    const lookup = main
      .locator("summary")
      .filter({ hasText: "Thông tin tra cứu" })
      .first();
    if (await lookup.isVisible()) await lookup.click();
    await main.getByText(code, { exact: false }).first().waitFor();
    await main.getByText(value, { exact: false }).first().waitFor();
    if (out)
      await detail.screenshot({
        path: join(out, "TC-US-08-01-detail.png"),
        fullPage: true,
        style: "nextjs-portal{display:none!important}",
      });
    await main.getByText("Tiến trình duyệt", { exact: true }).first().click();
    await main.getByText(step, { exact: false }).first().waitFor();
    assert.match(await main.innerText(), /Chờ phê duyệt|Đang chờ|Chờ duyệt/i);
    if (out)
      await detail.screenshot({
        path: join(out, "TC-US-08-01-step.png"),
        fullPage: true,
        style: "nextjs-portal{display:none!important}",
      });
    console.log("TC-US-08-01 PASS");
  } finally {
    if (process.env.F03_EVIDENCE)
      await page.context().tracing.stop({
        path: join(process.env.F03_EVIDENCE, "TC-US-08-01.zip"),
      });
    await page.request.post(base + "/api/auth/logout");
  }
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  server?.closeAllConnections();
  server?.close();
  await Promise.race([
    web?.close(),
    new Promise((resolve) => setTimeout(resolve, 3000)),
  ]);
  // Chỉ xóa bản sao tạm do lần chạy này tạo.
  if (dirname(realpathSync(dir)) === parent && realpathSync(dir) === dir) {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}
process.exit(process.exitCode ?? 0);
