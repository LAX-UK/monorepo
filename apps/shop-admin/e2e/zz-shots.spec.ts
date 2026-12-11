import { mkdirSync } from "node:fs";
import path from "node:path";
import { type Page, test } from "@playwright/test";

const outDir = process.env.SHOTS_DIR ?? path.resolve("shots");
mkdirSync(outDir, { recursive: true });

const VIEWPORTS = [
  { w: 1440, h: 1000 },
  { w: 375, h: 812 },
];
const SCHEMES = ["light", "dark"] as const;
type Scheme = (typeof SCHEMES)[number];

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

import {
  administratorAccount,
  closeStaffSession,
  openStaffSession,
} from "./support/page-session.js";

const authBase = process.env.AUTH_BASE_URL ?? "http://localhost:3003";
void authBase;

test("lax admin pages", async ({ browser, baseURL }) => {
  test.setTimeout(900_000);
  const account = administratorAccount();
  if (!account || !baseURL) throw new Error("administrator credentials are required");
  for (const vp of VIEWPORTS) {
    for (const scheme of SCHEMES) {
      const session = await openStaffSession({
        browser,
        baseURL,
        account,
        theme: scheme,
        viewport: { width: vp.w, height: vp.h },
      });
      const page = session.page;
      const pages: Array<[string, string]> = [
        ["/delivery-quotes", "lax-admin-delivery-quotes"],
        ["/production", "lax-admin-production"],
        ["/framing", "lax-admin-framing"],
        ["/leads", "lax-admin-leads"],
        ["/orders", "lax-admin-orders"],
      ];
      for (const [url, name] of pages) {
        if (!(await visit(page, url))) continue;
        await shoot(page, name, vp, scheme);
      }
      for (const [list, link, name] of [
        ["/leads", 'main a[href^="/leads/"]', "lax-admin-lead-detail"],
        [
          "/artworks",
          'main a[href^="/artworks/"]:not([href$="/new"]):not([href$="/import"])',
          "lax-admin-artwork-detail",
        ],
      ] as const) {
        if (!(await visit(page, list))) continue;
        const href = await page
          .locator(link)
          .first()
          .getAttribute("href")
          .catch(() => null);
        if (href && (await visit(page, href))) await shoot(page, name, vp, scheme);
      }
      await closeStaffSession(session);
    }
  }
});
