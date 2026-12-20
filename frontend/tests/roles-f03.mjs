import assert from "node:assert/strict";
import { cpSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join, resolve } from "node:path";
import next from "next";
import { chromium, request } from "playwright-core";

// Chạy qua npm run test:us07 ở backend. Dùng bản sao riêng để không ghi vào .next đang chạy.
assert.equal(process.env.APRO_ENV, "qa");
assert.match(process.env.APRO_API_URL ?? "", /^http:\/\/127\.0\.0\.1:\d+$/);
assert(process.env.F03_REVOKE_PASSWORD);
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
    await page.locator("#login-email").fill("qa.f03.revoke@example.com");
    await page
      .locator("input[type=password]")
      .fill(process.env.F03_REVOKE_PASSWORD);
    await page.locator(".auth-submit").click();
    await page.waitForURL(base + "/dashboard");
    if (process.env.F03_EVIDENCE)
      await page
        .context()
        .tracing.start({ screenshots: true, snapshots: false, sources: false });
    await page.goto(base + "/profile", { waitUntil: "domcontentloaded" });

    const {
      F03_A: A,
      F03_L: L,
      F03_ADMIN: adminId,
      F03_EVIDENCE: out,
    } = process.env;
    const header = "X-Employee-Assignment-Id";
    const units = () =>
      page.request.get(base + "/api/organization/units", {
        headers: { [header]: A },
      });
    const nav = page.locator('a[href="/organization"]');
    const evidence = async (phase) => {
      if (out)
        await page.screenshot({
          path: join(out, "TC-US-07-07-" + phase + ".png"),
          style: "nextjs-portal{display:none!important}",
        });
    };
    await nav.first().waitFor({ state: "visible" });
    const first = await units();
    assert.equal(first.status(), 200);
    assert.equal((await first.json()).data.length, 4);
    await evidence("before");
    const admin = await request.newContext({
      baseURL: process.env.APRO_API_URL,
    });
    try {
      const auth = await admin.post("/auth/login", {
        data: {
          email: "qa.f03.admin@example.com",
          password: process.env.F03_ADMIN_PASSWORD,
        },
      });
      assert.equal(auth.status(), 200);
      const revoke = await admin.patch(
        "/employee-assignments/" + A + "/role-assignments/" + L + "/revoke",
        { headers: { [header]: adminId } },
      );
      assert.equal(revoke.status(), 200);
      const result = await revoke.json();
      assert.equal(result.code, "ROLE_ASSIGNMENT_REVOKED");
      assert.equal(result.data.id, L);
      assert(result.data.revokedAt);
    } finally {
      await admin.dispose();
    }
    const second = await units();
    assert.equal(second.status(), 403);
    assert.equal((await second.json()).code, "MISSING_PERMISSION");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page
      .locator(".profile-assignments li[data-current=true]")
      .filter({ hasText: "Chưa được cấp vai trò" })
      .waitFor();
    assert.equal(await nav.count(), 0);
    await evidence("after");
    console.log("TC-US-07-07 PASS");
  } finally {
    if (process.env.F03_EVIDENCE)
      await page.context().tracing.stop({
        path: join(process.env.F03_EVIDENCE, "TC-US-07-07.zip"),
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
