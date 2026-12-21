import assert from "node:assert/strict";
import { cpSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join, resolve } from "node:path";
import next from "next";
import { chromium } from "playwright-core";
import { verifyUI } from "./evidence-f01.mjs";

// Chạy qua npm run test:f01:ui ở backend. Dùng bản sao riêng để không ghi vào .next đang chạy.
assert.equal(process.env.APRO_ENV, "qa");
assert.match(process.env.APRO_API_URL ?? "", /^http:\/\/127\.0\.0\.1:\d+$/);
assert(process.env.F01_ACTIVE_PASSWORD);
const parent = realpathSync(process.cwd());
const dir = mkdtempSync(join(parent, "apro-f01-ui-"));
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
  if (process.env.F01_UI_CASE === "TC-US-03-18") {
    const { runPasswordReset } = await import("./password-reset-f01.mjs");
    await runPasswordReset(browser, base);
  } else if (process.env.F01_UI_CASE) {
    const { runAccounts } = await import("./accounts-f01.mjs");
    await runAccounts(browser, base, process.env.F01_UI_CASE);
  } else {
    const page = await browser.newPage();
    page.setDefaultTimeout(35000);
    await page.route("**/*", (route) =>
      new URL(route.request().url()).origin === base
        ? route.continue()
        : route.abort(),
    );
    try {
      const login = await page.goto(base + "/login", {
        waitUntil: "domcontentloaded",
      });
      assert.equal(login.status(), 200);
      await page.locator("#login-email").fill("qa.active@example.com");
      await page
        .locator("input[type=password]")
        .fill(process.env.F01_ACTIVE_PASSWORD);
      await page.locator(".auth-submit").click();
      await page.waitForURL(base + "/dashboard");
      const menu = page
        .getByRole("button", { name: "Menu tài khoản của Nguyễn An" })
        .first();
      await menu.click();
      await page.getByRole("menuitem", { name: "Đăng xuất" }).click();
      const loggedOut = page.waitForResponse(
        (r) =>
          r.url() === base + "/api/auth/logout" &&
          r.request().method() === "POST",
      );
      await page.getByRole("button", { name: "Xác nhận" }).click();
      assert.equal((await loggedOut).status(), 200);
      await page.waitForURL(base + "/login");
      await verifyUI(page, "Truy cập lại sau đăng xuất", async () => {
        await page.goto(base + "/dashboard", { waitUntil: "domcontentloaded" });
        await page.waitForURL(base + "/login");
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.locator("#login-email").waitFor();
        assert.equal(page.url(), base + "/login");
        assert.equal(await page.locator(".account-trigger").count(), 0);
        assert.equal(
          (await page.context().cookies()).some(
            (c) => c.name === "apro_session",
          ),
          false,
        );
      });
      console.log("TC-US-02-16 PASS");
    } finally {
      if (
        (await page.context().cookies()).some((c) => c.name === "apro_session")
      ) {
        await page.request.post(base + "/api/auth/logout");
      }
    }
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
