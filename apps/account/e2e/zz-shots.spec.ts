import { mkdirSync } from "node:fs";
import path from "node:path";
import { type Browser, type BrowserContext, type Page, test } from "@playwright/test";

const outDir = process.env.SHOTS_DIR ?? path.resolve("shots");
mkdirSync(outDir, { recursive: true });

const VIEWPORTS = [
  { w: 1440, h: 1000 },
  { w: 375, h: 812 },
];
const SCHEMES = ["light", "dark"] as const;
type Scheme = (typeof SCHEMES)[number];

async function context(
  browser: Browser,
  baseURL: string,
  scheme: Scheme,
  vp: { w: number; h: number },
  storageState?: string,
): Promise<BrowserContext> {
  const ctx = await browser.newContext({
    baseURL,
    colorScheme: scheme,
    reducedMotion: "reduce",
    viewport: { width: vp.w, height: vp.h },
    ...(storageState ? { storageState } : {}),
  });
  await ctx.addCookies([
    { name: "lax_theme", value: scheme, url: baseURL },
    { name: "lax_staff_theme", value: scheme, url: baseURL },
  ]);
  return ctx;
}

async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
}

async function shoot(page: Page, name: string, vp: { w: number }, scheme: Scheme) {
  await settle(page);
  await page.screenshot({ path: path.join(outDir, `${name}-${vp.w}-${scheme}.png`) });
}

async function visit(page: Page, url: string): Promise<boolean> {
  try {
    const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45_000 });
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
    return Boolean(res && res.status() < 400);
  } catch (error) {
    console.warn(`visit ${url} failed: ${error}`);
    return false;
  }
}

const SECONDARY =
  'main button[class*="border-lax-control-edge"], main button[class*="border-lax-line-strong"]';

async function hoverSecondary(page: Page, name: string, vp: { w: number }, scheme: Scheme) {
  const secondary = page.locator(SECONDARY).first();
  if (await secondary.count()) {
    await secondary.hover().catch(() => undefined);
    await shoot(page, `${name}-secondary-hover`, vp, scheme);
  }
}
import { accountAuthState } from "./helpers/account-auth-state";

const PAGES = ["profile", "security", "alerts", "privacy", "portfolio", "help"];

test("account pages", async ({ browser, baseURL }) => {
  test.setTimeout(900_000);
  for (const vp of VIEWPORTS) {
    for (const scheme of SCHEMES) {
      const ctx = await context(browser, baseURL as string, scheme, vp, accountAuthState.collector);
      const page = await ctx.newPage();
      for (const slug of PAGES) {
        if (!(await visit(page, `/account/${slug}`))) continue;
        await shoot(page, `account-${slug}`, vp, scheme);
        await hoverSecondary(page, `account-${slug}`, vp, scheme);
      }
      await ctx.close();
    }
  }
});
