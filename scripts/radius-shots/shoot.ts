import { mkdirSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";

const OUT = process.env.SHOTS_DIR ?? "shots";

export const VARIANTS = [
  { id: "1440-light", scheme: "light", width: 1440, height: 900 },
  { id: "1440-dark", scheme: "dark", width: 1440, height: 900 },
  { id: "375-light", scheme: "light", width: 375, height: 812 },
  { id: "375-dark", scheme: "dark", width: 375, height: 812 },
] as const;

type Variant = (typeof VARIANTS)[number];

async function openVariant(page: Page, origin: string, urlPath: string, v: Variant) {
  await page.context().addCookies([
    { name: "lax_theme", value: v.scheme, url: origin },
    { name: "lax_staff_theme", value: v.scheme, url: origin },
  ]);
  await page.emulateMedia({ colorScheme: v.scheme, reducedMotion: "reduce" });
  await page.setViewportSize({ width: v.width, height: v.height });
  await page.goto(urlPath, { waitUntil: "domcontentloaded" });
  await page.locator("main, #main-content").first().waitFor({ timeout: 45_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({
    content: "*,*::before,*::after{animation:none!important;transition:none!important}",
  });
  await page.waitForTimeout(2500);
}

/** Captures `urlPath` in each variant: theme cookies, colour scheme and window size. */
export async function shootPage(page: Page, origin: string, name: string, urlPath: string) {
  mkdirSync(OUT, { recursive: true });
  for (const v of VARIANTS) {
    await openVariant(page, origin, urlPath, v);
    await page.screenshot({ path: path.join(OUT, `${name}-${v.id}.png`), fullPage: true });
  }
}

/** Captures the first element matching `selector` in each variant, after `prepare` ran. */
export async function shootElement(
  page: Page,
  origin: string,
  name: string,
  urlPath: string,
  selector: string,
  prepare?: (page: Page) => Promise<void>,
) {
  mkdirSync(OUT, { recursive: true });
  for (const v of VARIANTS) {
    await openVariant(page, origin, urlPath, v);
    const target = page.locator(selector).first();
    await target.evaluate((el) => el.scrollIntoView({ block: "center" }));
    if (prepare) await prepare(page);
    const box = await target.boundingBox();
    if (!box) throw new Error(`no box for ${selector}`);
    await page.screenshot({
      path: path.join(OUT, `${name}-${v.id}.png`),
      clip: { x: box.x, y: box.y, width: box.width, height: box.height },
    });
  }
}
