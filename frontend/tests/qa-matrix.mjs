import assert from "node:assert/strict";
import { cpSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join, resolve } from "node:path";
import next from "next";
import { chromium } from "playwright-core";

// Chạy qua npm run test:qa ở backend. Dùng bản sao riêng để không ghi vào .next đang chạy.
assert.equal(process.env.APRO_ENV, "qa");
assert.match(process.env.APRO_API_URL ?? "", /^http:\/\/127\.0\.0\.1:\d+$/);
assert(process.env.QA_DIR);
const parent = realpathSync(process.cwd());
const dir = mkdtempSync(join(parent, "apro-qa-ui-"));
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

  const { default: check } = await import("./qa-views.mjs");
  const pages = new Map();
  async function open(user, cookie, tab = "") {
    const key = user + tab;
    if (!pages.has(key)) {
      const ctx = await browser.newContext({
        viewport: { width: 1560, height: 1080 },
        acceptDownloads: true,
      });
      const idx = cookie.indexOf("=");
      await ctx.addCookies([
        { name: cookie.slice(0, idx), value: cookie.slice(idx + 1), url: base },
      ]);
      await ctx.route("**/*", (r) =>
        new URL(r.request().url()).origin === base ? r.continue() : r.abort(),
      );
      const page = await ctx.newPage();
      page.setDefaultTimeout(12500);
      pages.set(key, page);
    }
    const page = pages.get(key);
    const split = cookie.indexOf("=");
    await page
      .context()
      .addCookies([
        {
          name: cookie.slice(0, split),
          value: cookie.slice(split + 1),
          url: base,
        },
      ]);
    return page;
  }
  process.send({ ready: true });
  await new Promise((done) => {
    process.on("disconnect", done);
    process.on("message", async (m) => {
      if (m.close) {
        done();
        return;
      }
      const page = await open(m.user, m.cookie);
      const evidence = join(process.env.QA_DIR, m.id + "-" + m.phase);
      const capture = async () =>
        page.screenshot({
          path: evidence + ".png",
          style: "nextjs-portal{display:none!important}",
          timeout: 10000,
        });
      try {
        if (m.url)
          await page.goto(base + m.url, {
            waitUntil: "domcontentloaded",
            timeout: 60000,
          });
        await check({ page, m, base, evidence, open, assert });
        await capture();
        process.send({ done: true });
      } catch (e) {
        await capture().catch(() => {});
        const body = await page
          .locator("body")
          .innerText({ timeout: 2000 })
          .catch(() => "");
        process.send({
          error: e.message.slice(0, 400),
          body: body.slice(0, 1400),
        });
      }
    });
  });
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
