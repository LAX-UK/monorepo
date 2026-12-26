#!/usr/bin/env node
/**
 * Screenshots of the stale-edit Notice on the real lot and sale edit forms (/dev/stale-edit).
 * The form is saved and the server action's answer is replaced with the API's 409 `stale_version`,
 * so the Notice is the one the forms really show. Needs the web app running in dev on :3000.
 *
 *   node scripts/stale-edit-shots.mjs <out-dir> [baseURL]
 */
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(path.join(process.cwd(), "apps/web/package.json"));
const { chromium } = require("playwright");

const out = process.argv[2];
const base = process.argv[3] ?? "http://localhost:3000";
if (!out) throw new Error("usage: stale-edit-shots.mjs <out-dir> [baseURL]");
mkdirSync(out, { recursive: true });

const CHANGED = new Date(Date.now() - 4 * 60_000).toISOString();
const SIZES = [
  { id: "1440", width: 1440, height: 900 },
  { id: "375", width: 375, height: 812 },
];

/** A server action's reply in the flight format: the result object is the action's return value. */
function actionReply(result) {
  return `0:{"a":"$@1","f":"","b":"development"}\n1:${JSON.stringify(result)}\n`;
}

const browser = await chromium.launch({
  executablePath: process.env.LAX_SHOTS_CHROMIUM ?? "/opt/pw-browsers/chromium",
});
// Set LAX_SHOTS_RECORDS=catalog and LAX_SHOTS_PREFIX=before to photograph one form, and what the
// build under test shows for the refusal ("before" builds do not know the notice).
const records = (process.env.LAX_SHOTS_RECORDS ?? "lot,sale").split(",");
const prefix = process.env.LAX_SHOTS_PREFIX ? `${process.env.LAX_SHOTS_PREFIX}-` : "";
const waitFor = process.env.LAX_SHOTS_WAIT_TEXT;
for (const record of records) {
  const noun = record === "catalog" ? "lot" : record;
  for (const size of SIZES) {
    for (const scheme of ["light", "dark"]) {
      const ctx = await browser.newContext({
        viewport: { width: size.width, height: size.height },
        colorScheme: scheme,
        deviceScaleFactor: 2,
      });
      await ctx.addCookies([{ name: "lax_theme", value: scheme, url: base }]);
      const page = await ctx.newPage();
      await page.route("**/dev/stale-edit**", async (route) => {
        const req = route.request();
        if (req.method() === "POST" && req.headers()["next-action"]) {
          await route.fulfill({
            status: 200,
            contentType: "text/x-component",
            body: actionReply({
              ok: false,
              error: `This ${noun} was updated by someone else. Reload and try again.`,
              status: 409,
              errorCode: "stale_version",
              meta: { code: "stale_version", currentUpdatedAt: CHANGED },
            }),
          });
          return;
        }
        await route.continue();
      });
      await page.goto(`${base}/dev/stale-edit?only=${record}`, {
        waitUntil: "load",
        timeout: 90_000,
      });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(1500);
      await page
        .getByRole("button", { name: "Reject all" })
        .click({ timeout: 10_000 })
        .catch(() => {});
      await page.getByRole("button", { name: /^Save/ }).first().click();
      const notice = page
        .getByRole("alert")
        .filter({ hasText: waitFor ?? `This ${noun} was updated` });
      await notice.waitFor({ timeout: 20_000 }).catch(async (error) => {
        await page.screenshot({ path: path.join(out, `failed-${record}.png`), fullPage: true });
        throw error;
      });
      await notice.scrollIntoViewIfNeeded();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      if (overflow) console.warn(`horizontal scroll: ${record} ${size.id} ${scheme}`);
      await page.screenshot({
        path: path.join(out, `${prefix}${record}-form-conflict-${size.id}-${scheme}.png`),
      });
      await ctx.close();
    }
  }
}
await browser.close();
