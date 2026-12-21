import assert from "node:assert/strict";
import { cpSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join, resolve } from "node:path";
import next from "next";
import { chromium } from "playwright-core";

// Chạy qua npm run test:us04 ở backend. Dùng bản sao riêng để không ghi vào .next đang chạy.
assert.equal(process.env.APRO_ENV, "qa");
assert.match(process.env.APRO_API_URL ?? "", /^http:\/\/127\.0\.0\.1:\d+$/);
assert(process.env.F02_ADMIN_PASSWORD);
const parent = realpathSync(process.cwd());
const dir = mkdtempSync(join(parent, "apro-f02-ui-"));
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
    await page.locator("#login-email").fill("qa.f02.admin@example.com");
    await page
      .locator("input[type=password]")
      .fill(process.env.F02_ADMIN_PASSWORD);
    await page.locator(".auth-submit").click();
    await page.waitForURL(base + "/dashboard");
    if (process.env.F02_PEOPLE_CASE) {
      const { runPeople } = await import("./people-f02.mjs");
      await runPeople(page, base, process.env.F02_PEOPLE_CASE);
    } else {
      await page.goto(base + "/organization", {
        waitUntil: "domcontentloaded",
      });
      const button = (name) => page.getByRole("button", { name, exact: true });
      await button("Thêm đơn vị").first().click();
      const form = page.locator("form.directory-dialog-form");
      await form.locator("input").fill("QA-N2");
      await form.locator("select").nth(0).selectOption("TEAM");
      await form.locator("select").nth(1).selectOption(process.env.F02_PARENT);
      const [posted] = await Promise.all([
        page.waitForResponse(
          (r) =>
            r.url().endsWith("/organization/units") &&
            r.request().method() === "POST",
        ),
        form.getByRole("button", { name: "Thêm đơn vị", exact: true }).click(),
      ]);
      assert.equal(posted.status(), 201);
      await form.waitFor({ state: "hidden" });
      const out = process.env.F02_EVIDENCE;
      if (out)
        await page
          .context()
          .tracing.start({
            screenshots: true,
            snapshots: false,
            sources: false,
          });
      try {
        await page.reload({ waitUntil: "domcontentloaded" });
        await button("Thêm đơn vị").first().waitFor();
        for (const name of ["Công ty F02", "Khối vận hành", "Phòng kế hoạch"]) {
          const toggle = button("Mở rộng " + name);
          if (await toggle.isVisible()) await toggle.click();
        }
        await page
          .getByPlaceholder("Tìm theo tên hoặc mã đơn vị…")
          .fill("QA-N2");
        const row = page
          .locator("tbody tr")
          .filter({ has: page.getByText("QA-N2", { exact: true }) });
        await row.first().waitFor();
        assert.equal(await row.count(), 1);
        await row.getByText("Nhóm", { exact: true }).waitFor();
        await row
          .getByText("Công ty F02 › Khối vận hành › Phòng kế hoạch", {
            exact: true,
          })
          .waitFor();
        if (out)
          await page.screenshot({
            path: join(out, "TC-US-04-02.png"),
            animations: "disabled",
            style: "nextjs-portal{display:none!important}",
          });
      } finally {
        if (out)
          await page
            .context()
            .tracing.stop({ path: join(out, "TC-US-04-02.zip") });
      }
      console.log("TC-US-04-02 PASS");
    }
  } finally {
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
