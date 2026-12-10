#!/usr/bin/env node
// Temporary: captures signed-in and staff screens for a design review. Not for merge.
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const require = createRequire(path.resolve("apps/web/package.json"));
const { chromium } = require("@playwright/test");

const OUT = process.env.SHOTS_DIR ?? "/tmp/family-shots";
const PASSWORD = "Password123!";
const set = process.env.SHOT_SET ?? "bid";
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

async function signIn(page, origin, loginPath, email) {
  flush();
  await page.goto(origin + loginPath, { waitUntil: "domcontentloaded", timeout: 60000 });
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
  await pw.fill(PASSWORD);
  const submit = page.getByRole("button", { name: /^sign in$/i }).first();
  if (await submit.isVisible().catch(() => false)) await submit.click();
  else await page.locator("form").first().evaluate((f) => f.requestSubmit());
  await page.waitForURL((u) => u.origin === origin, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(3000);
  log.push(`signed in ${email} at ${origin} -> ${page.url()}`);
}

async function settle(page) {
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1200);
}

async function shoot(page, name) {
  const file = path.join(OUT, `${name}.jpg`);
  await page
    .screenshot({ path: file, fullPage: true, type: "jpeg", quality: 72 })
    .catch(async () => {
      await page.screenshot({ path: file, type: "jpeg", quality: 72 }).catch(() => {});
    });
}

async function openMenu(page) {
  const cands = [
    page.locator('header button[aria-haspopup="menu"]').last(),
    page.locator('header button[aria-haspopup="dialog"]').last(),
    page.getByRole("button", { name: /account|your account|menu|profile/i }).last(),
  ];
  for (const c of cands) {
    if (await c.isVisible().catch(() => false)) {
      await c.click().catch(() => {});
      await page.waitForTimeout(700);
      return true;
    }
  }
  return false;
}

async function runSurface(browser, s) {
  for (const theme of ["light", "dark"]) {
    const ctx = await browser.newContext({ colorScheme: theme, viewport: { width: 1440, height: 900 } });
    const host = new URL(s.origin).hostname;
    await ctx.addCookies([{ name: "lax_theme", value: theme, domain: host, path: "/" }]);
    const page = await ctx.newPage();
    try {
      if (s.loginPath) await signIn(page, s.origin, s.loginPath, s.email);
    } catch (e) {
      log.push(`SIGN-IN FAIL ${s.key} ${theme}: ${e.message}`);
    }
    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
      for (const r of s.routes) {
        try {
          const resp = await page.goto(s.origin + r.path, { waitUntil: "domcontentloaded", timeout: 60000 });
          await settle(page);
          await dismissCookies(page);
          const name = `${s.key}__${r.name}__${width}-${theme}`;
          await shoot(page, name);
          log.push(`${name} ${resp?.status()} ${page.url()}`);
          if (r.menu && (await openMenu(page))) await shoot(page, `${name}__menu`);
        } catch (e) {
          log.push(`FAIL ${s.key} ${r.name} ${width} ${theme}: ${e.message}`);
        }
      }
    }
    await ctx.close();
  }
}

async function hosted(browser, origin) {
  // Signed-out hosted sign-in, started from Account's login route.
  for (const theme of ["light", "dark"]) {
    for (const width of [1440, 375]) {
      const ctx = await browser.newContext({
        colorScheme: theme,
        viewport: { width, height: width === 375 ? 812 : 900 },
      });
      const page = await ctx.newPage();
      try {
        await page.goto(`${origin}/api/auth/login?returnTo=%2Faccount`, {
          waitUntil: "domcontentloaded",
          timeout: 60000,
        });
        await settle(page);
        await shoot(page, `hosted__sign-in-email__${width}-${theme}`);
        const cont = page.getByRole("button", { name: /^continue$/i });
        if (await cont.isVisible().catch(() => false)) {
          await cont.click();
          await page.waitForTimeout(1200);
          await shoot(page, `hosted__sign-in-empty-error__${width}-${theme}`);
        }
        const em = page.locator('#email, input[name="email"]').first();
        if (await em.isVisible().catch(() => false)) {
          await em.fill("collector@lax.bid");
          await cont.click().catch(() => {});
        }
        const pw = page.locator('input[name="password"]').first();
        await pw.waitFor({ state: "visible", timeout: 20000 });
        await settle(page);
        await shoot(page, `hosted__sign-in-password__${width}-${theme}`);
        flush();
        await pw.fill("wrong-password-for-shot");
        await page.getByRole("button", { name: /^sign in$/i }).first().click();
        await page.waitForTimeout(2500);
        await shoot(page, `hosted__sign-in-wrong-password__${width}-${theme}`);
        log.push(`hosted ${width} ${theme} ok`);
      } catch (e) {
        log.push(`FAIL hosted ${width} ${theme}: ${e.message}`);
      }
      await ctx.close();
    }
  }
}

const BID = "http://localhost:3000";
const surfaces = {
  bid: [
    {
      key: "bid-client",
      origin: BID,
      loginPath: "/login?email=user1%40lax.bid",
      email: "user1@lax.bid",
      routes: [
        { name: "home", path: "/home", menu: true },
        { name: "bids", path: "/bids" },
        { name: "watching", path: "/watching" },
        { name: "purchases", path: "/purchases" },
        { name: "notifications", path: "/notifications" },
        { name: "selling", path: "/selling" },
        { name: "settings", path: "/settings" },
        { name: "collection", path: "/collection" },
        { name: "not-found", path: "/bids/no-such-page-zz" },
      ],
    },
    {
      key: "bid-org",
      origin: BID,
      loginPath: "/login?email=estate-owner%40lax.bid",
      email: "estate-owner@lax.bid",
      routes: [
        { name: "home", path: "/home", menu: true },
        { name: "purchases", path: "/purchases" },
        { name: "selling", path: "/selling" },
        { name: "team", path: "/team" },
        { name: "settings", path: "/settings" },
      ],
    },
    {
      key: "bid-admin",
      origin: BID,
      loginPath: "/login?email=admin%40lax.bid&next=%2Fadmin",
      email: "admin@lax.bid",
      routes: [
        { name: "dashboard", path: "/admin", menu: true },
        { name: "lots", path: "/admin/lots" },
        { name: "clients", path: "/admin/clients" },
        { name: "sales", path: "/admin/sales" },
        { name: "payments", path: "/admin/payments" },
        { name: "staff", path: "/admin/staff" },
        { name: "enquiries", path: "/admin/enquiries" },
        { name: "kit", path: "/admin/kit" },
        { name: "not-found", path: "/admin/no-such-page-zz" },
      ],
    },
    {
      key: "lax-admin",
      origin: "http://localhost:3030",
      loginPath: "/login",
      email: "admin@lax.bid",
      routes: [
        { name: "overview", path: "/overview", menu: true },
        { name: "orders", path: "/orders" },
        { name: "artworks", path: "/artworks" },
        { name: "clients", path: "/clients" },
        { name: "staff", path: "/staff" },
        { name: "settings", path: "/settings" },
        { name: "enquiries", path: "/enquiries" },
        { name: "not-found", path: "/no-such-page-zz" },
      ],
    },
    {
      key: "shop",
      origin: "http://localhost:3020",
      loginPath: "/login",
      email: "user1@lax.bid",
      routes: [
        { name: "account", path: "/account", menu: true },
        { name: "orders", path: "/orders" },
        { name: "basket", path: "/basket" },
        { name: "alerts", path: "/alerts" },
        { name: "not-found", path: "/no-such-page-zz" },
      ],
    },
  ],
  account: [
    {
      key: "account",
      origin: "http://localhost:3040",
      loginPath: "/api/auth/login?returnTo=%2Faccount",
      email: "collector@lax.bid",
      routes: [
        { name: "home", path: "/account", menu: true },
        { name: "profile", path: "/account/profile" },
        { name: "security", path: "/account/security" },
        { name: "alerts", path: "/account/alerts" },
        { name: "portfolio", path: "/account/portfolio" },
        { name: "privacy", path: "/account/privacy" },
        { name: "selling", path: "/account/selling" },
        { name: "help", path: "/account/help" },
        { name: "not-found", path: "/account/no-such-page-zz" },
      ],
    },
  ],
};

const browser = await chromium.launch();
try {
  for (const s of surfaces[set]) {
    log.push(`== ${s.key}`);
    await runSurface(browser, s);
  }
  if (set === "account") await hosted(browser, "http://localhost:3040");
} finally {
  await browser.close();
  writeFileSync(path.join(OUT, `log-${set}.txt`), `${log.join("\n")}\n`);
  console.log(log.join("\n"));
}
