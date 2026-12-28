export default async function check({
  page: p,
  m,
  base,
  evidence,
  open,
  assert,
}) {
  const main = p.locator("main");
  await main.waitFor();
  if (m.phase === "kpi02")
    return (await import("./kpi02.mjs")).default(p, m);
  const text = (s) =>
    main
      .getByText(s, { exact: false })
      .filter({ visible: true })
      .first()
      .waitFor();
  if (m.phase === "preview" || m.phase === "bounds") {
    await text("Xem trước");
    if (m.phase === "bounds") {
      const show = async () => {
        await text("Điểm");
        const openPanel = main.getByRole("button", {
          name: "Mở bảng Thuộc tính",
        });
        if (await openPanel.isVisible()) await openPanel.click();
      };
      await show();
      const lo = main.getByLabel("Giá trị nhỏ nhất", { exact: true }),
        hi = main.getByLabel("Giá trị lớn nhất", { exact: true });
      await lo.fill("0");
      await hi.fill("10");
      await main.getByRole("button", { name: "Lưu nháp", exact: true }).click();
      await p.waitForURL(base + "/forms");
      await p.goto(base + m.url, { waitUntil: "domcontentloaded" });
      await show();
      await lo.waitFor();
      assert.equal(await lo.inputValue(), "0");
      assert.equal(await hi.inputValue(), "10");
      return;
    }
    await main.getByText("Xem trước", { exact: true }).first().click();
    await p.waitForTimeout(350);
    const body = await p.locator("body").innerText();
    let idx = body.lastIndexOf("Xem trước biểu mẫu");
    for (const label of m.labels) {
      idx = body.indexOf(label, idx + 1);
      assert(idx >= 0, "Thiếu nhãn hoặc sai thứ tự " + label);
    }
    return;
  }
  if (m.actor) {
    await p.evaluate(
      (id) => sessionStorage.setItem("apro:assignment", id),
      m.actor,
    );
    await p.reload({ waitUntil: "domcontentloaded" });
    await main.waitFor();
  }
  if (m.csv) {
    const btn = main.getByText("Xuất CSV", { exact: true });
    await btn.waitFor();
    const [file] = await Promise.all([p.waitForEvent("download"), btn.click()]);
    await file.saveAs(evidence + ".csv");
    const data = (await import("node:fs")).readFileSync(
      evidence + ".csv",
      "utf8",
    );
    assert.deepEqual(
      (data.match(/YC-[A-Z0-9]{8}/g) || []).sort(),
      m.csv.sort(),
    );
    assert.equal(data.split("Chờ phê duyệt").length - 1, m.csv.length);
    return;
  }
  if (m.print) {
    await main.getByText("Tùy chọn in").click();
    await main.getByLabel("In số tham chiếu").check();
    const paper = main.locator(".document-paper").first(),
      s = await paper.innerText();
    await p.pdf({
      path: evidence + ".pdf",
      format: "A4",
      printBackground: true,
    });
    assert(
      s.includes(m.print) &&
        s.includes("Chi phí đi Đà Nẵng") &&
        s.includes("Số tiền") &&
        s.replace(/[., ]/g, "").includes("5000000"),
      s.slice(0, 270),
    );
    return;
  }
  if (m.empty) {
    await text("Hồ sơ đang chờ");
    await main.getByRole("button", { name: "Tùy chỉnh", exact: true }).click();
    const range = main.getByRole("form", { name: "Khoảng ngày tùy chỉnh" });
    for (const label of ["Từ ngày", "Đến ngày"]) {
      await range.getByLabel(label, { exact: true }).click();
      const prev = p.getByRole("button", { name: "Tháng trước", exact: true });
      await prev.click();
      await prev.click();
      await p
        .locator(".date-picker-days:visible button")
        .nth(label === "Từ ngày" ? 1 : 4)
        .click();
    }
    await range.getByRole("button", { name: "Áp dụng" }).click();
    await text("Chưa có bước xử lý trong khoảng này");
    assert(!(await main.innerText()).includes("NaN"));
    return;
  }
  if (m.review) {
    const card = main.locator(".form-library-card").filter({
      has: p.getByRole("button", {
        name: m.templateName.toLocaleUpperCase("vi"),
        exact: true,
      }),
    });
    const feedback = card.locator(".form-card-feedback");
    await feedback.waitFor();
    assert.equal((await feedback.textContent()).trim(), "Góp ý" + m.review);
    return;
  }
  if (m.comment) {
    await text(m.comment);
    await p.reload();
    await text(m.comment);
    const item = main.locator("li").filter({ has: p.getByText(m.comment, { exact: true }) });
    assert.equal(await item.count(), 1);
    assert.equal(await item.locator("b").innerText(), "Nguyễn Thu Hà");
    await p.goto(base + m.other);
    await text("Chưa có tin nhắn.");
    assert.equal(await main.getByText(m.comment).count(), 0);
    await p.goBack();
    await text(m.comment);
    return;
  }
  if (m.phase === "delegated") {
    // The page shell is visible before the request and its approval history load.
    await main.locator(".request-detail").waitFor({ timeout: 30000 });
  }
  if (m.tab) await main.getByText(m.tab, { exact: true }).first().click();
  if (m.contains) {
    for (const s of m.contains) await text(s);
    for (const s of m.exclude || [])
      assert(!(await main.innerText()).includes(s));
    return;
  }
  if (m.rounds) {
    await main.getByText("Tiến trình duyệt", { exact: true }).first().click();
    const sel = main.locator(".workflow-progress select");
    assert.equal(await sel.inputValue(), "2");
    await sel.selectOption("1");
    await text("Sửa mục chi");
    return;
  }
  if (m.hidden) {
    await p.waitForLoadState("networkidle");
    const s = await p.locator("body").innerText();
    assert(s.length > 20 && !m.hidden.some((x) => s.includes(x)));
    return;
  }
  if (m.notice) {
    await main.locator(".notice-row").first().click();
    await p.waitForURL(base + "/inbox/" + m.notice);
    await text(m.text);
    return;
  }
  if (m.submitScore) {
    const input = main.locator("#field-diem");
    await input.waitFor();
    assert.equal(await input.getAttribute("min"), "0");
    assert.equal(await input.getAttribute("max"), "10");
    const send = main.getByRole("button", {
      name: "Gửi phê duyệt",
      exact: true,
    });
    for (const [value, warning] of [
      ["-1", "lớn hơn hoặc bằng 0"],
      ["11", "nhỏ hơn hoặc bằng 10"],
    ]) {
      await input.fill(value);
      await send.click();
      await text(warning);
    }
    await input.fill("5");
    await send.click();
    await p.getByRole("button", { name: "Xác nhận", exact: true }).click();
    await p.waitForURL(/\/requests\/[a-f0-9-]{36}$/);
    await main.getByText("5", { exact: true }).first().waitFor();
    return;
  }
  if (m.value) {
    await main.getByText(m.value, { exact: true }).first().waitFor();
    return;
  }
  if (m.also) {
    await text(m.text);
    await main.getByText("Tệp đính kèm (").first().click();
    await text(m.also);
    return;
  }
  if (m.text?.endsWith(".pdf"))
    await main.getByText("Tệp đính kèm (").first().click();
  if (m.text) {
    await text(m.text);
    return;
  }
  throw Error("Chưa định nghĩa đối chiếu " + m.phase);
}
