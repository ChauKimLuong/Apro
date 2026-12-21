import assert from "node:assert/strict";
import { join } from "node:path";
export async function runPeople(page, base, code) {
  assert(["TC-US-05-02", "TC-US-05-11"].includes(code));
  const create = code === "TC-US-05-02";
  const email = create
    ? "qa.f02.newuser@example.com"
    : "qa.f02.worker@example.com";
  const manager = create ? "Phạm Thanh Sơn" : "Võ Hoàng Nam";
  const unit = create ? "Phòng kế hoạch" : "Nhóm đang làm việc";
  const button = (name) => page.getByRole("button", { name, exact: true });
  const card = page
    .locator(".assignment-card")
    .filter({ hasText: "Phân công chính" });
  const open = async () => {
    await page.getByPlaceholder("Mã nhân viên, họ tên, email…").fill(email);
    await page
      .locator("tbody tr")
      .filter({ hasText: email })
      .locator(".person-cell")
      .click();
    await page.getByText("Lịch sử phân công", { exact: true }).waitFor();
  };
  await page.goto(base + "/people", { waitUntil: "domcontentloaded" });
  await open();
  if (create) await button("Thêm phân công").click();
  else {
    await card.getByText(/Quản lý: Phạm Thanh Sơn/).waitFor();
    await card.getByRole("button", { name: "Sửa phân công" }).click();
  }
  const form = page.locator("form.directory-dialog-form");
  if (create) {
    await form.locator("select").nth(0).selectOption(process.env.F02_UNIT);
    await form.locator("select").nth(1).selectOption(process.env.F02_JOB);
    await form.locator("input[type=checkbox]").check();
  }
  await form
    .locator(".assignment-picker select")
    .selectOption(process.env.F02_MANAGER);
  const saved = page.waitForResponse(
    (r) => r.request().method() === "PATCH" && r.url().endsWith("/manager"),
  );
  await button("Lưu phân công").click();
  assert.equal((await saved).status(), 200);
  await form.waitFor({ state: "hidden" });
  const out = process.env.F02_EVIDENCE;
  if (out)
    await page
      .context()
      .tracing.start({ screenshots: true, snapshots: false, sources: false });
  try {
    await page.reload({ waitUntil: "domcontentloaded" });
    await open();
    await card.getByText("Chuyên viên F02", { exact: true }).waitFor();
    await card.getByText(unit, { exact: true }).waitFor();
    await card
      .getByText("Quản lý: " + manager + " · Phân công chính", { exact: true })
      .waitFor();
    assert.equal(await card.count(), 1);
    assert.equal(
      await page.locator(".assignment-card").count(),
      create ? 1 : 2,
    );
    await card.scrollIntoViewIfNeeded();
    if (out)
      await page.screenshot({
        path: join(out, code + ".png"),
        animations: "disabled",
        style: "nextjs-portal{display:none!important}",
      });
  } finally {
    if (out)
      await page.context().tracing.stop({ path: join(out, code + ".zip") });
  }
  console.log(code + " PASS");
}
