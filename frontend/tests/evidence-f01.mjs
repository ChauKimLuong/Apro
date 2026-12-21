import { join } from "node:path";

// Trace only the verification step. No form entry, DOM, network payloads or sources.
export async function verifyUI(page, step, verify) {
  const root = process.env.APRO_F01_REPORT;
  if (!root) return verify();
  const id = process.env.F01_UI_CASE || "TC-US-02-16";
  const trace = page.context().tracing;
  await trace.start({
    title: id + " • " + step,
    screenshots: true,
    snapshots: false,
    sources: false,
  });
  try {
    await verify();
    await page.screenshot({
      path: join(root, "screenshots", id + ".png"),
      animations: "disabled",
      mask: [
        page
          .locator("input:visible")
          .filter({ visible: true })
          .and(page.locator(":not(:placeholder-shown)")),
      ],
      style: "nextjs-portal { display:none !important }",
    });
  } finally {
    await trace.stop({ path: join(root, "traces", id + ".zip") });
  }
}
