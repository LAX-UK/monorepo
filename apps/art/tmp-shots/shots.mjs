import { chromium } from "@playwright/test";

const BASE = `${process.env.SHOT_ORIGIN ?? "http://localhost:3050"}/dev/artwork-viewer`;
const out = process.argv[2] ?? "shots";
const sizes = { 1440: { width: 1440, height: 900 }, 375: { width: 375, height: 812 } };
const browser = await chromium.launch();

async function shoot(size, scheme, name, scenario, act) {
  const ctx = await browser.newContext({
    viewport: sizes[size],
    colorScheme: scheme,
    hasTouch: size === "375",
    isMobile: size === "375",
    deviceScaleFactor: 2,
  });
  const page = await ctx.newPage();
  await page.goto(`${BASE}?scenario=${scenario}&open=1`, { waitUntil: "commit" });
  await page.locator('[role="dialog"]').waitFor({ timeout: 30000 });
  await page.waitForTimeout(scenario === "loading" || scenario === "failed" ? 2500 : 1500);
  if (act) await act(page);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/${size}-${scheme}-${name}.png` });
  await ctx.close();
}

const zoom = async (page) => {
  await page.getByRole("button", { name: "Zoom in" }).first().click({ force: true });
  await page.waitForTimeout(800);
};

for (const size of ["1440", "375"]) {
  for (const scheme of ["light", "dark"]) {
    await shoot(size, scheme, "fitted", "fitted");
    await shoot(size, scheme, "zoomed", "fitted", zoom);
    await shoot(size, scheme, "loading", "loading");
    await shoot(size, scheme, "failed", "failed");
    await shoot(size, scheme, "one", "one");
    await shoot(size, scheme, "video", "video");
  }
}
await browser.close();
