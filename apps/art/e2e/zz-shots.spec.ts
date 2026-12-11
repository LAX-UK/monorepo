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

async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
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

for (const vp of VIEWPORTS) {
  for (const scheme of SCHEMES) {
    test(`art pages ${vp.w} ${scheme}`, async ({ browser, baseURL }) => {
      test.setTimeout(240_000);
      const ctx = await browser.newContext({
        baseURL: baseURL as string,
        colorScheme: scheme,
        reducedMotion: "reduce",
        viewport: { width: vp.w, height: vp.h },
      });
      await ctx.addCookies([{ name: "lax_theme", value: scheme, url: baseURL as string }]);
      const page = await ctx.newPage();
      const tag = `${vp.w}-${scheme}`;
      const shoot = async (name: string) => {
        await settle(page);
        await page.screenshot({ path: path.join(outDir, `${name}-${tag}.png`) });
      };
      for (const [url, name] of [
        ["/artworks", "art-artworks"],
        ["/artworks?view=list", "art-artworks-list"],
      ] as const) {
        if (await visit(page, url)) await shoot(name);
      }
      if (await visit(page, "/zz-shots")) {
        const application = page.locator("#application");
        await settle(page);
        await application.screenshot({
          path: path.join(outDir, `art-application-form-${tag}.png`),
        });
        const action = page.getByRole("button", { name: "Save and finish later" });
        await action.hover();
        await shoot("art-application-save-hover");
        await action.focus();
        await page.keyboard.press("Shift+Tab");
        await page.keyboard.press("Tab");
        await shoot("art-application-save-focus");
      }
      await ctx.close();
    });
  }
}
