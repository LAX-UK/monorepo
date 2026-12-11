import { mkdirSync } from "node:fs";
import path from "node:path";
import { type Browser, type BrowserContext, type Page, test } from "@playwright/test";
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

async function shootEl(
  page: Page,
  selector: string,
  name: string,
  vp: { w: number },
  scheme: Scheme,
) {
  await settle(page);
  const el = page.locator(selector).first();
  await el.scrollIntoViewIfNeeded();
  await el.screenshot({ path: path.join(outDir, `${name}-${vp.w}-${scheme}.png`) });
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

test.describe("screenshots", () => {
  test.setTimeout(900_000);

  test("kit sheet at client density and the ATG trigger", async ({ browser, baseURL }) => {
    for (const vp of VIEWPORTS) {
      for (const scheme of SCHEMES) {
        const ctx = await context(browser, baseURL as string, scheme, vp);
        const page = await ctx.newPage();
        if (await visit(page, "/dev/zz-shots")) {
          await shootEl(
            page,
            'section[aria-labelledby="buttons-title"]',
            "kit-client-buttons",
            vp,
            scheme,
          );
          await shootEl(page, "#atg", "atg-trigger-rest", vp, scheme);
          await page.getByRole("button", { name: /How bidding on ATG works/ }).hover();
          await shootEl(page, "#atg", "atg-trigger-hover", vp, scheme);
          await page.getByRole("button", { name: /How bidding on ATG works/ }).click();
          await page.waitForTimeout(400);
          await shoot(page, "atg-trigger-open", vp, scheme);
        }
        await ctx.close();
      }
    }
  });

  test("staff pages", async ({ browser, baseURL }) => {
    const pages: Array<[string, string]> = [
      ["/admin/kit", "bid-admin-kit"],
      ["/admin/onboarding-issues", "bid-admin-onboarding-issues"],
      ["/admin/disputes", "bid-admin-disputes"],
      ["/admin/purchase-problems", "bid-admin-purchase-problems"],
      ["/admin/event-rsvps", "bid-admin-event-rsvps"],
      ["/admin/clients", "bid-admin-clients"],
    ];
    for (const vp of VIEWPORTS) {
      for (const scheme of SCHEMES) {
        const ctx = await context(browser, baseURL as string, scheme, vp, roleAuthState.staff);
        const page = await ctx.newPage();
        for (const [url, name] of pages) {
          if (!(await visit(page, url))) continue;
          if (name === "bid-admin-kit") {
            await shootEl(
              page,
              'section[aria-labelledby="buttons-title"]',
              "bid-admin-kit-buttons",
              vp,
              scheme,
            );
          } else {
            await shoot(page, name, vp, scheme);
          }
        }
        // A client's detail page, with its linked legal entities and screening.
        if (await visit(page, "/admin/clients")) {
          const href = await page
            .locator('main a[href^="/admin/clients/"]')
            .first()
            .getAttribute("href")
            .catch(() => null);
          if (href && (await visit(page, href)))
            await shoot(page, "bid-admin-client-detail", vp, scheme);
        }
        // An event's RSVP detail, with its linked sale and contact links.
        if (await visit(page, "/admin/event-rsvps")) {
          const href = await page
            .locator('main a[href^="/admin/event-rsvps/"]')
            .first()
            .getAttribute("href")
            .catch(() => null);
          if (href && (await visit(page, href)))
            await shoot(page, "bid-admin-event-detail", vp, scheme);
        }
        await ctx.close();
      }
    }
  });

  test("client workspace", async ({ browser, baseURL }) => {
    const pages: Array<[string, string]> = [
      ["/settings", "client-settings"],
      ["/bids", "client-bids"],
      ["/watching", "client-watching"],
      ["/purchases", "client-purchases"],
      ["/selling", "client-selling"],
      ["/collection", "client-collection"],
    ];
    for (const vp of VIEWPORTS) {
      for (const scheme of SCHEMES) {
        const ctx = await context(browser, baseURL as string, scheme, vp, roleAuthState.client);
        const page = await ctx.newPage();
        for (const [url, name] of pages) {
          if (!(await visit(page, url))) continue;
          await shoot(page, name, vp, scheme);
          const secondary = page
            .locator(
              'main button[class*="border-lax-control-edge"], main button[class*="border-lax-line-strong"]',
            )
            .first();
          if (await secondary.count()) {
            await secondary.hover().catch(() => undefined);
            await shoot(page, `${name}-secondary-hover`, vp, scheme);
          }
        }
        await ctx.close();
      }
    }
  });

  test("lot page", async ({ browser, baseURL }) => {
    for (const vp of VIEWPORTS) {
      for (const scheme of SCHEMES) {
        const ctx = await context(browser, baseURL as string, scheme, vp, roleAuthState.client);
        const page = await ctx.newPage();
        let lotHref: string | null = null;
        if (await visit(page, "/sales")) {
          lotHref = await page
            .locator('a[href^="/lot/"]')
            .first()
            .getAttribute("href")
            .catch(() => null);
          if (!lotHref) {
            const saleHref = await page
              .locator('a[href^="/sales/"]')
              .first()
              .getAttribute("href")
              .catch(() => null);
            if (saleHref && (await visit(page, saleHref))) {
              lotHref = await page
                .locator('a[href^="/lot/"]')
                .first()
                .getAttribute("href")
                .catch(() => null);
            }
          }
        }
        if (lotHref && (await visit(page, lotHref))) await shoot(page, "lot-page", vp, scheme);
        await ctx.close();
      }
    }
  });
});
