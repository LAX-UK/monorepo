import { mkdirSync } from "node:fs";
import path from "node:path";
import { type Browser, type BrowserContext, type Locator, type Page, test } from "@playwright/test";
import { roleAuthState } from "./helpers/auth-state";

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
    await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => undefined);
    return Boolean(res && res.status() < 400);
  } catch (error) {
    console.warn(`visit ${url} failed: ${error}`);
    return false;
  }
}

async function shootRegion(
  page: Page,
  locator: Locator,
  name: string,
  vp: { w: number },
  scheme: Scheme,
) {
  if (!(await locator.count())) {
    console.warn(`no match for ${name}`);
    return;
  }
  await settle(page);
  await locator.first().scrollIntoViewIfNeeded();
  await locator.first().screenshot({ path: path.join(outDir, `${name}-${vp.w}-${scheme}.png`) });
}

for (const vp of VIEWPORTS) {
  for (const scheme of SCHEMES) {
    test.describe(`screenshots ${vp.w} ${scheme}`, () => {
      test.setTimeout(240_000);

      test("public pages and kit sheet", async ({ browser, baseURL }) => {
        const ctx = await context(browser, baseURL as string, scheme, vp);
        const page = await ctx.newPage();
        if (await visit(page, "/")) {
          const how = page.getByRole("link", { name: /How selling works/i });
          await shootRegion(
            page,
            how.locator("xpath=ancestor::section[1]"),
            "home-selling-band",
            vp,
            scheme,
          );
          await shootRegion(
            page,
            page.locator('[data-testid="lot-card"]'),
            "home-lot-card",
            vp,
            scheme,
          );
        }
        for (const [url, name] of [
          ["/sell", "sell"],
          ["/results", "results"],
        ] as const) {
          if (await visit(page, url)) await shoot(page, name, vp, scheme);
        }
        if (await visit(page, "/dev/zz-shots")) {
          await shootRegion(
            page,
            page.locator('section[aria-labelledby="buttons-title"]'),
            "kit-client-buttons",
            vp,
            scheme,
          );
          await shootRegion(
            page,
            page
              .getByText("Danger", { exact: true })
              .first()
              .locator("xpath=ancestor::*[.//button][1]"),
            "kit-danger-secondary-states",
            vp,
            scheme,
          );
          await shootRegion(page, page.locator("#atg"), "atg-trigger-rest", vp, scheme);
          await shootRegion(page, page.locator("#kv"), "keyvalue-long-links", vp, scheme);
        }
        await ctx.close();
      });

      test("staff pages", async ({ browser, baseURL }) => {
        const ctx = await context(browser, baseURL as string, scheme, vp, roleAuthState.staff);
        const page = await ctx.newPage();
        for (const [url, name] of [
          ["/admin/kit", "bid-admin-kit"],
          ["/admin/onboarding-issues", "bid-admin-onboarding-issues"],
          ["/admin/disputes", "bid-admin-disputes"],
          ["/admin/purchase-problems", "bid-admin-purchase-problems"],
          ["/admin/clients", "bid-admin-clients"],
        ] as const) {
          if (await visit(page, url)) await shoot(page, name, vp, scheme);
        }
        for (const [list, link, name] of [
          ["/admin/clients", 'main a[href^="/admin/clients/"]', "bid-admin-client-detail"],
          ["/admin/event-rsvps", 'main a[href^="/admin/event-rsvps/"]', "bid-admin-event-detail"],
        ] as const) {
          if (!(await visit(page, list))) continue;
          const href = await page
            .locator(link)
            .first()
            .getAttribute("href")
            .catch(() => null);
          if (href && (await visit(page, href))) await shoot(page, name, vp, scheme);
        }
        await ctx.close();
      });
    });
  }
}
