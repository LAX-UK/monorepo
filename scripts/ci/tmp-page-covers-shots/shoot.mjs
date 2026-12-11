#!/usr/bin/env node
import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
// Temporary: captures the Page pictures admin screens for a design review. Not for merge.
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(path.resolve("apps/web/package.json"));
const { chromium } = require("@playwright/test");

const OUT = process.env.SHOTS_DIR ?? "/tmp/page-covers-shots";
const ORIGIN = "http://localhost:3000";
const BASE = "/admin/settings/page-pictures";
mkdirSync(OUT, { recursive: true });
const log = [];

function flush() {
  try {
    execSync("node scripts/ci/flush-auth-rate-limits.mjs", { stdio: "ignore" });
  } catch {}
}

async function dismissCookies(page) {
  for (const re of [/^essential only$/i, /^accept/i, /^reject/i, /^ok$/i]) {
    const b = page.getByRole("button", { name: re }).first();
    if (await b.isVisible().catch(() => false)) {
      await b.click().catch(() => {});
      return;
    }
  }
}

async function signIn(page, email) {
  flush();
  await page.goto(`${ORIGIN}/login?email=${encodeURIComponent(email)}&next=%2Fadmin`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await dismissCookies(page);
  const em = page.locator('#email, input[name="email"], input[type="email"]').first();
  const pw = page.locator('input[name="password"], input[autocomplete="current-password"]').first();
  await Promise.race([
    em.waitFor({ state: "visible", timeout: 45000 }),
    pw.waitFor({ state: "visible", timeout: 45000 }),
  ]).catch(() => {});
  if (await em.isVisible().catch(() => false)) await em.fill(email);
  const cont = page.getByRole("button", { name: /^continue$/i });
  if (await cont.isVisible().catch(() => false)) await cont.click();
  await pw.waitFor({ state: "visible", timeout: 30000 });
  await pw.fill("Password123!");
  const submit = page.getByRole("button", { name: /^sign in$/i }).first();
  if (await submit.isVisible().catch(() => false)) await submit.click();
  else
    await page
      .locator("form")
      .first()
      .evaluate((f) => f.requestSubmit());
  await page.waitForURL((u) => u.origin === ORIGIN, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(3000);
  log.push(`signed in ${email} -> ${page.url()}`);
}

async function settle(page) {
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1200);
}

async function shoot(page, name) {
  const file = path.join(OUT, `${name}.jpg`);
  await page.screenshot({ path: file, fullPage: true, type: "jpeg", quality: 80 }).catch(() => {});
  log.push(name);
}

async function open(page, route) {
  const resp = await page.goto(ORIGIN + route, { waitUntil: "domcontentloaded", timeout: 60000 });
  await settle(page);
  await dismissCookies(page);
  log.push(`${route} ${resp?.status()}`);
}

async function run(browser, who, tag) {
  for (const theme of ["light", "dark"]) {
    const ctx = await browser.newContext({
      colorScheme: theme,
      viewport: { width: 1440, height: 900 },
    });
    await ctx.addCookies([{ name: "lax_theme", value: theme, domain: "localhost", path: "/" }]);
    const page = await ctx.newPage();
    try {
      await signIn(page, who);
    } catch (e) {
      log.push(`SIGN-IN FAIL ${tag} ${theme}: ${e.message}`);
    }
    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
      const suffix = `${width}-${theme}`;
      try {
        await open(page, BASE);
        await shoot(page, `${tag}__list__${suffix}`);
        // filled: a wide picture
        await open(page, `${BASE}/sell`);
        await shoot(page, `${tag}__edit-filled__${suffix}`);
        // warning: a picture under 2000px wide shown as a photo
        await open(page, `${BASE}/about`);
        await shoot(page, `${tag}__edit-narrow-warning__${suffix}`);
        // empty: no picture chosen yet
        await open(page, `${BASE}/private_sales`);
        await shoot(page, `${tag}__edit-empty__${suffix}`);
        if (tag === "editor") {
          await open(page, `${BASE}/private_sales`);
          await page
            .getByRole("radio", { name: /object cover/i })
            .check({ timeout: 8000 })
            .catch(() => {});
          await page
            .getByRole("button", { name: /^save picture$/i })
            .click({ timeout: 8000 })
            .catch(() => {});
          await page.waitForTimeout(1000);
          await shoot(page, `${tag}__edit-error-no-picture__${suffix}`);
          await open(page, `${BASE}/sell`);
          await page
            .getByLabel(/credit lot/i)
            .first()
            .fill("00000000-0000-4000-8000-00000000dead", { timeout: 8000 })
            .catch(() => {});
          await page
            .getByRole("button", { name: /^save picture$/i })
            .click({ timeout: 8000 })
            .catch(() => {});
          await page.waitForTimeout(2500);
          await shoot(page, `${tag}__edit-error-credit-lot__${suffix}`);
        }
        await open(page, `${BASE}/no-such-page`);
        await shoot(page, `${tag}__not-found__${suffix}`);
      } catch (e) {
        log.push(`FAIL ${tag} ${suffix}: ${e.message}`);
      }
    }
    await ctx.close();
  }
}

const browser = await chromium.launch();
try {
  await run(browser, "admin@lax.bid", "editor");
} finally {
  await browser.close();
  writeFileSync(path.join(OUT, "log.txt"), `${log.join("\n")}\n`);
  console.log(log.join("\n"));
}
