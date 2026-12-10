import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import pg from "pg";
import { dropApiCatalogueCacheAt } from "../home-lighthouse/api-cache.mjs";
import { purgeHomeCache } from "../home-lighthouse/cache.mjs";
import { moveSalesTo } from "../home-lighthouse/move-sales.mjs";
import { waitForState } from "../home-lighthouse/wait-for-state.mjs";

const { chromium } = createRequire(new URL("../../../apps/web/package.json", import.meta.url))(
  "@playwright/test",
);
const baseUrl = "http://localhost:3000";
const out = "/tmp/home-empty-states";
mkdirSync(out, { recursive: true });

async function switchTo(state) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await moveSalesTo(client, state);
  } finally {
    await client.end();
  }
  await dropApiCatalogueCacheAt(process.env.REDIS_URL);
  await purgeHomeCache({ baseUrl, secret: process.env.WEB_REVALIDATE_SECRET });
  await waitForState(state, { baseUrl, timeoutMs: 60_000 });
}

const viewports = [
  { w: 1440, h: 900 },
  { w: 375, h: 812 },
];
const browser = await chromium.launch({ args: ["--no-sandbox"] });
for (const state of ["recentResults", "betweenSeasons"]) {
  await switchTo(state);
  for (const { w, h } of viewports) {
    for (const scheme of ["light", "dark"]) {
      const ctx = await browser.newContext({
        viewport: { width: w, height: h },
        colorScheme: scheme,
        reducedMotion: "reduce",
      });
      const page = await ctx.newPage();
      await page.goto(baseUrl, { waitUntil: "load" });
      const reject = page.getByRole("button", { name: /reject all/i });
      if (await reject.isVisible({ timeout: 8_000 }).catch(() => false)) {
        await reject.click();
        await reject.waitFor({ state: "hidden", timeout: 5_000 }).catch(() => {});
      } else console.log("no cookie banner seen", state, w, scheme);
      await page.evaluate(async () => {
        const step = window.innerHeight / 2;
        for (let y = 0; y < document.body.scrollHeight; y += step) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 250));
        }
        window.scrollTo(0, 0);
      });
      await page.evaluate(() => document.fonts.ready);
      await page
        .waitForFunction(() => [...document.images].every((i) => i.complete), null, {
          timeout: 30_000,
        })
        .catch(() => console.log("images not all complete"));
      await page.waitForTimeout(800);
      const broken = await page.evaluate(() =>
        [...document.images]
          .filter((i) => i.complete && i.naturalWidth === 0)
          .map((i) => i.currentSrc || i.src),
      );
      if (broken.length) console.log("BROKEN IMAGES", state, w, scheme, broken);
      await page.screenshot({ path: `${out}/${state}-${w}-${scheme}.png`, fullPage: true });
      console.log("shot", state, w, scheme);
      await ctx.close();
    }
  }
}
await browser.close();
