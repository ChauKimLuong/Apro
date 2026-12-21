import assert from "node:assert/strict";
import { cpSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join, resolve } from "node:path";
import next from "next";
import { chromium } from "playwright-core";

// Chạy qua npm run test:us06 ở backend. Dùng bản sao riêng để không ghi vào .next đang chạy.
assert.equal(process.env.APRO_ENV, "qa");
assert.match(process.env.APRO_API_URL ?? "", /^http:\/\/127\.0\.0\.1:\d+$/);
assert(process.env.F03_DUAL_PASSWORD);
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
    await page.locator("#login-email").fill("qa.f03.dual@example.com");
    await page
      .locator("input[type=password]")
      .fill(process.env.F03_DUAL_PASSWORD);
    await page.locator(".auth-submit").click();
    await page.waitForURL(base + "/dashboard");
    if (process.env.F03_EVIDENCE)
      await page
        .context()
        .tracing.start({ screenshots: true, snapshots: false, sources: false });
    await page.goto(base + "/profile", { waitUntil: "domcontentloaded" });
    const list = page.locator(".profile-assignments li");
    const select = page.locator(".assignment-switch-form select");
    const current = page.locator(".profile-assignments li[data-current=true]");
    const out = process.env.F03_EVIDENCE;
    await select.waitFor();
    assert.equal(await list.count(), 2);
    assert.equal(await select.locator("option").count(), 2);
    const a = list.filter({ hasText: "F03 A" }),
      b = list.filter({ hasText: "F03 B" });
    const check = async (unit, role, yes, no) => {
      await current.filter({ hasText: unit }).waitFor();
      assert.deepEqual(await current.locator(".tag").allTextContents(), [role]);
      await page
        .locator('a[href="' + yes + '"]')
        .first()
        .waitFor({ state: "attached" });
      assert.equal(await page.locator('a[href="' + no + '"]').count(), 0);
      if (out)
        await page.screenshot({
          path: join(out, "TC-US-06-01-" + unit.at(-1) + ".png"),
          style: "nextjs-portal{display:none!important}",
        });
    };
    const switchTo = async (id) => {
      await select.selectOption(id);
      await page.locator(".assignment-switch-form button").click();
    };
    await check("F03 A", "F03_USER", "/people", "/organization");
    await switchTo(process.env.F03_B);
    await check("F03 B", "F03_ORG1", "/organization", "/people");
    await page.reload({ waitUntil: "domcontentloaded" });
    await check("F03 B", "F03_ORG1", "/organization", "/people");
    const labels = [await a.innerText(), await b.innerText()];
    await switchTo(process.env.F03_A);
    await check("F03 A", "F03_USER", "/people", "/organization");
    console.log(
      "F03_UI " +
        JSON.stringify({ labels, changes: ["A", "B", "reload B", "A"] }),
    );
  } finally {
    if (process.env.F03_EVIDENCE)
      await page.context().tracing.stop({
        path: join(process.env.F03_EVIDENCE, "TC-US-06-01.zip"),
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
