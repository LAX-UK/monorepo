import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const out = "shots";
mkdirSync(out, { recursive: true });
const base = "http://localhost:3000/dev/kit";
const browser = await chromium.launch();
for (const scheme of ["light", "dark"]) {
  for (const [vp, size] of [
    ["desktop", { width: 1280, height: 900 }],
    ["375", { width: 375, height: 812 }],
  ]) {
    const ctx = await browser.newContext({ viewport: size, colorScheme: scheme });
    await ctx.addCookies([{ name: "lax_theme", value: scheme, url: "http://localhost:3000" }]);
    const page = await ctx.newPage();
    await page.goto(base, { waitUntil: "networkidle", timeout: 120000 });
    await page.waitForTimeout(1500);
    const name = `${scheme}-${vp}`;
    for (const id of ["status", "list-toolbar"]) {
      const el = page.locator(`section[aria-labelledby="${id}-title"]`).first();
      await el.scrollIntoViewIfNeeded();
      await el.screenshot({ path: `${out}/${name}-${id}.png` });
    }
    const section = page.locator(`section[aria-labelledby="list-toolbar-title"]`).first();
    await section
      .getByRole("button", { name: /^Filter/ })
      .first()
      .click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${out}/${name}-filter-sheet.png` });
    await ctx.close();
  }
}
await browser.close();
