// Temporary: captures Home (and for Bid a lot page) at four widths in the light scheme.
// usage: node capture.mjs <bid|shop|art> <baseUrl> <outDir>
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const [app, baseUrl, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const widths = [375, 768, 1024, 1440];
const browser = await chromium.launch();

async function shoot(page, name) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${outDir}/${name}.png`, fullPage: false, animations: "disabled" });
  await page.screenshot({
    path: `${outDir}/${name}-full.png`,
    fullPage: true,
    animations: "disabled",
  });
}

for (const width of widths) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    colorScheme: "light",
    reducedMotion: "reduce",
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date("2026-12-11T12:00:00Z"));
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  // Dismiss nothing: the cookie dock is part of the page and must match on both sides.
  await shoot(page, `home-${width}`);
  if (app === "bid") {
    const href = await page
      .locator('a[href^="/lot/"]')
      .first()
      .getAttribute("href")
      .catch(() => null);
    console.log(`lot link at ${width}: ${href}`);
    if (href) {
      await page.goto(new URL(href, baseUrl).toString(), { waitUntil: "domcontentloaded" });
      await shoot(page, `lot-${width}`);
    }
  }
  await context.close();
}
await browser.close();
