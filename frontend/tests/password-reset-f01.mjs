import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { verifyUI } from "./evidence-f01.mjs";
import { setTimeout as wait } from "node:timers/promises";

async function readCode(email) {
  const host = "http://127.0.0.1:8025/api/v1/";
  for (let i = 0; i < 40; i++) {
    const inbox = await fetch(
      host + "search?query=" + encodeURIComponent("to:" + email),
    );
    assert(inbox.ok);
    const mail = (await inbox.json()).messages.find((m) =>
      m.To.some((t) => t.Address === email),
    );
    if (mail) {
      const message = await fetch(
        host + "message/" + encodeURIComponent(mail.ID),
      );
      const otp = /\b\d{6}\b/.exec((await message.json()).Text)?.[0];
      assert(otp, "Thư không chứa OTP 6 chữ số");
      return otp;
    }
    await wait(200);
  }
  throw Error("Không thấy thư thử nghiệm trong Mailpit");
}

export async function runPasswordReset(browser, base) {
  const email = process.env.F01_NEW_EMAIL;
  assert.match(email, /^qa\.us03\.[a-f0-9-]+@example\.com$/);
  const page = await browser.newPage();
  page.setDefaultTimeout(35000);
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === base
      ? route.continue()
      : route.abort(),
  );
  try {
    await page.goto(base + "/login", { waitUntil: "domcontentloaded" });
    await page.getByRole("link", { name: "Quên mật khẩu?" }).first().click();
    await page.waitForURL(base + "/forgot-password");
    await page.locator("form.auth-form input[type=email]").fill(email);
    await page.getByRole("button", { name: "Gửi mã đặt lại" }).click();
    const code = page.locator("input[autocomplete=one-time-code]");
    await code.waitFor();
    await code.fill(await readCode(email));
    const password = randomBytes(24).toString("base64url");
    await page.locator("input[autocomplete=new-password]").fill(password);
    await page.getByRole("button", { name: "Lưu mật khẩu" }).click();
    await page.getByText(/Đã cập nhật mật khẩu mới/).waitFor();
    await verifyUI(page, "Xác nhận khôi phục mật khẩu", async () => {
      await page.getByRole("link", { name: "Đăng nhập lại" }).waitFor();
    });
    await page.getByRole("link", { name: "Đăng nhập lại" }).click();
    await page.waitForURL(base + "/login");
    async function login(value) {
      await page.locator("#login-email").fill(email);
      await page.locator("input[type=password]").fill(value);
      const response = page.waitForResponse(
        (r) => r.url() === base + "/api/auth/login",
      );
      await page.locator(".auth-submit").click();
      return (await response).status();
    }
    assert.equal(await login(process.env.F01_ORIGINAL_PASSWORD), 401);
    assert.equal(await login(password), 200);
    await page.waitForURL(base + "/dashboard");
    await page.locator(".account-trigger").first().waitFor();
    const me = await page.request.get(base + "/api/auth/me");
    assert.equal((await me.json()).email, email);
    console.log("TC-US-03-18 PASS");
  } finally {
    if (
      (await page.context().cookies()).some((c) => c.name === "apro_session")
    ) {
      await page.request.post(base + "/api/auth/logout");
    }
    await page.context().close();
  }
}
