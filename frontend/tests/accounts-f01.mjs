import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { verifyUI } from "./evidence-f01.mjs";

async function temporaryPassword(email) {
  // Chỉ đọc thư của địa chỉ ngẫu nhiên vừa cấp trong lần chạy này.
  assert.match(email, /^qa\.f01\.[a-f0-9-]+@example\.com$/);
  const mail = "http://127.0.0.1:8025/api/v1/";
  const search = await fetch(
    mail + "search?query=" + encodeURIComponent("to:" + email),
  );
  assert(search.ok);
  const { messages } = await search.json();
  const match = messages.find((msg) =>
    msg.To.some((to) => to.Address === email),
  );
  assert(match, "Chưa tìm thấy thư cấp tài khoản F-01 trong Mailpit");
  const result = await fetch(mail + "message/" + encodeURIComponent(match.ID));
  assert(result.ok);
  const { Text } = await result.json();
  const password = /Mật khẩu tạm: (\S+)/u.exec(Text)?.[1];
  assert(password, "Thư thiếu mật khẩu tạm");
  return password;
}

export async function runAccounts(browser, base, id) {
  const pages = [];
  async function login(email, password) {
    const page = await browser.newPage();
    pages.push(page);
    page.setDefaultTimeout(35000);
    await page.route("**/*", (route) =>
      new URL(route.request().url()).origin === base
        ? route.continue()
        : route.abort(),
    );
    await page.goto(base + "/login", { waitUntil: "domcontentloaded" });
    await page.locator("#login-email").fill(email);
    await page.locator("input[type=password]").fill(password);
    await page.locator(".auth-submit").click();
    return page;
  }
  try {
    if (id === "TC-US-01-07") {
      const email = process.env.F01_NEW_EMAIL;
      const temporary = await temporaryPassword(email);
      const page = await login(email, temporary);
      await page
        .getByText("Đổi mật khẩu tạm thời", { exact: true })
        .first()
        .waitFor();
      await verifyUI(page, "Bắt buộc đổi mật khẩu tạm", async () => {
        await page
          .getByText("Đổi mật khẩu tạm thời", { exact: true })
          .first()
          .waitFor();
        assert.equal(await page.locator(".account-trigger").count(), 0);
      });
      const password = randomBytes(24).toString("base64url");
      await page
        .locator("input[autocomplete=current-password]")
        .fill(temporary);
      await page.locator("input[autocomplete=new-password]").fill(password);
      const changed = page.waitForResponse(
        (r) => r.url() === base + "/api/auth/password",
      );
      await page.getByRole("button", { name: "Lưu mật khẩu" }).click();
      assert.equal((await changed).status(), 200);
      await page.waitForURL(base + "/login");
      await page.locator("#login-email").waitFor();
      const signedIn = await login(email, password);
      await signedIn.waitForURL(base + "/dashboard");
      await signedIn
        .getByRole("button", { name: "Menu tài khoản của Nguyễn An" })
        .first()
        .waitFor();
      const me = await signedIn.request.get(base + "/api/auth/me");
      assert.equal((await me.json()).email, email);
    } else {
      assert.equal(id, "TC-US-01-13");
      const admin = await login(
        "qa.admin@example.com",
        process.env.F01_ADMIN_PASSWORD,
      );
      await admin.waitForURL(base + "/dashboard");
      await admin.goto(base + "/people", { waitUntil: "domcontentloaded" });
      const email = "qa.locked@example.com";
      const row = admin.locator("tr").filter({ hasText: email });
      await row.getByText("Đã khóa", { exact: true }).waitFor();
      await row.locator(".person-cell").click();
      await admin
        .getByRole("button", { name: "Mở tài khoản", exact: true })
        .click();
      const updated = admin.waitForResponse(
        (r) => r.request().method() === "PATCH" && r.url().endsWith("/status"),
      );
      await admin
        .getByRole("button", { name: "Xác nhận", exact: true })
        .click();
      assert.equal((await updated).status(), 200);
      await admin.reload({ waitUntil: "domcontentloaded" });
      await verifyUI(admin, "Trạng thái sau khi mở khóa", async () => {
        await row.getByText("Đang hoạt động", { exact: true }).waitFor();
        await row.scrollIntoViewIfNeeded();
      });
      const employee = await login(email, process.env.F01_LOCKED_PASSWORD);
      await employee.waitForURL(base + "/dashboard");
      await employee
        .getByRole("button", { name: "Menu tài khoản của Trần Bình" })
        .first()
        .waitFor();
      const me = await employee.request.get(base + "/api/auth/me");
      assert.equal((await me.json()).email, email);
    }
    console.log(id + " PASS");
  } finally {
    for (const page of pages) {
      if (
        (await page.context().cookies()).some((c) => c.name === "apro_session")
      ) {
        await page.request.post(base + "/api/auth/logout");
      }
      await page.context().close();
    }
  }
}
