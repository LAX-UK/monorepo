import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";

const { chromium } = createRequire(new URL("../../../apps/web/package.json", import.meta.url))(
  "@playwright/test",
);
const baseUrl = "http://localhost:3000";
const out = "/tmp/home-quiet-states";
mkdirSync(out, { recursive: true });

const BEFORE_CLASS = "max-md:pt-[var(--header-height)]";
const AFTER_CLASS = "max-md:pt-[calc(var(--header-height)+2.75rem)]";

const browser = await chromium.launch({ args: ["--no-sandbox"] });
for (const scheme of ["light", "dark"]) {
  const ctx = await browser.newContext({
    viewport: { width: 375, height: 812 },
    colorScheme: scheme,
    reducedMotion: "reduce",
  });
  const page = await ctx.newPage();
  await page.goto(`${baseUrl}/dev/cover?only=between`, { waitUntil: "load" });
  const reject = page.getByRole("button", { name: /reject all/i });
  if (await reject.isVisible({ timeout: 8_000 }).catch(() => false)) await reject.click();
  await page.waitForTimeout(800);
  const root = page.locator("[data-cover-mode]").first();
  console.log("root classes", scheme, await root.getAttribute("class"));
  console.log("under header", await page.locator("[data-cover-under-header]").count());
  await page.screenshot({
    path: `${out}/cover-phone-after-${scheme}.png`,
    clip: { x: 0, y: 0, width: 375, height: 560 },
  });
  await root.evaluate(
    (el, [after, before]) => {
      el.classList.remove(after);
      el.classList.add(before);
    },
    [AFTER_CLASS, BEFORE_CLASS],
  );
  await page.waitForTimeout(300);
  await page.screenshot({
    path: `${out}/cover-phone-before-${scheme}.png`,
    clip: { x: 0, y: 0, width: 375, height: 560 },
  });
  await ctx.close();
}
await browser.close();
