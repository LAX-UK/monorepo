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
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/${size}-${scheme}-${name}.png` });
  await ctx.close();
}

const zoomIn = async (page) => {
  await page.keyboard.press("+");
  await page.waitForTimeout(800);
};
const zoomMax = async (page) => {
  for (let i = 0; i < 6; i += 1) await page.keyboard.press("+");
  await page.waitForTimeout(800);
};
const corner = (horizontal, vertical) => async (page) => {
  await zoomMax(page);
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press(horizontal);
    await page.keyboard.press(vertical);
  }
};
const focusStage = async (page) => {
  await page.keyboard.press("Shift");
  await page.evaluate(() => document.querySelector("[data-viewer-stage]")?.focus());
};
const tabs = (n) => async (page) => {
  for (let i = 0; i < n; i += 1) await page.keyboard.press("Tab");
};
// Close, Zoom, [the wall pill], [Full screen on desktop], Previous, Next, then the strip.
const tabsToStrip = (size) => (size === "1440" ? tabs(7) : tabs(4));

for (const size of ["1440", "375"]) {
  for (const scheme of ["light", "dark"]) {
    await shoot(size, scheme, "fitted", "fitted");
    await shoot(size, scheme, "zoomed", "fitted", zoomIn);
    await shoot(size, scheme, "zoomed-max-corner-end", "fitted", corner("ArrowLeft", "ArrowUp"));
    await shoot(
      size,
      scheme,
      "zoomed-max-corner-start",
      "fitted",
      corner("ArrowRight", "ArrowDown"),
    );
    await shoot(size, scheme, "loading", "loading");
    await shoot(size, scheme, "failed", "failed");
    await shoot(size, scheme, "one", "one");
    await shoot(size, scheme, "video", "video");
    await shoot(size, scheme, "focus-stage", "fitted", focusStage);
    await shoot(size, scheme, "focus-close", "fitted", tabs(1));
    await shoot(size, scheme, "focus-zoom", "fitted", tabs(2));
    await shoot(size, scheme, "focus-strip", "fitted", tabsToStrip(size));
  }
}
await browser.close();
