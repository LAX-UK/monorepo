#!/usr/bin/env node
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
// Temporary: captures every state of the Page pictures admin screens for a design review. Not for merge.
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(path.resolve("apps/web/package.json"));
const { chromium } = require("@playwright/test");

const OUT = process.env.SHOTS_DIR ?? "/tmp/page-covers-shots";
const DB = process.env.DATABASE_URL;
const ORIGIN = "http://localhost:3000";
const BASE = "/admin/settings/page-pictures";
mkdirSync(OUT, { recursive: true });
const log = [];

const sql = (statement) =>
  execFileSync("psql", [DB, "-t", "-A", "-v", "ON_ERROR_STOP=1", "-c", statement], {
    encoding: "utf8",
  }).trim();

function flush() {
  try {
    execFileSync("node", ["scripts/ci/flush-auth-rate-limits.mjs"], { stdio: "ignore" });
  } catch {}
}

/** Holds the page_cover table for `seconds`, so a read or write waits: the screen's loading and saving states. */
function holdTable(seconds) {
  const child = spawn(
    "psql",
    [
      DB,
      "-c",
      `BEGIN; LOCK TABLE page_cover IN ACCESS EXCLUSIVE MODE; SELECT pg_sleep(${seconds}); COMMIT;`,
    ],
    { stdio: "ignore" },
  );
  const done = new Promise((resolve) => child.on("exit", resolve));
  return { done };
}

// Lots to credit: one that sold, one that did not.
let SOLD = "";
let UNSOLD = "";
function pickLots() {
  const ids = sql("select id from lot where deleted_at is null order by id limit 2").split("\n");
  SOLD = ids[0];
  UNSOLD = ids[1];
  sql(
    `update lot set status = 'ended', winner_id = (select id from "user" order by id limit 1) where id = '${SOLD}'`,
  );
  sql(`update lot set status = 'draft', winner_id = null where id = '${UNSOLD}'`);
  sql(`update lot set title = 'Flow Field No. 7', lot_number = 12 where id = '${SOLD}'`);
  log.push(`sold lot ${SOLD}, unsold lot ${UNSOLD}`);
}

function seedMedia() {
  for (const [key, w, h] of [
    ["demo/page-cover-wide.jpg", 2400, 1200],
    ["demo/page-cover-narrow.jpg", 1200, 600],
    ["demo/page-cover-object.jpg", 1500, 1500],
  ]) {
    sql(
      `insert into media_asset (key, width, height, blur_data_url) values ('${key}', ${w}, ${h}, 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==') on conflict (key) do nothing`,
    );
  }
}

function resetCovers() {
  sql("delete from page_cover");
  sql(
    `insert into page_cover (page_key, image_key, image_width, image_height, focal_x, focal_y, look, alt, credit_lot_id, updated_by) values
     ('sell', 'demo/page-cover-wide.jpg', 2400, 1200, 0.5, 0.45, 'photo', 'A flow field painting', '${SOLD}', 'admin@lax.bid'),
     ('about', 'demo/page-cover-narrow.jpg', 1200, 600, 0.5, 0.5, 'photo', null, null, 'admin@lax.bid')`,
  );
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
  await page
    .screenshot({ path: path.join(OUT, `${name}.jpg`), fullPage: true, type: "jpeg", quality: 80 })
    .catch(() => {});
  log.push(`shot ${name}`);
}

async function open(page, route, wait = "domcontentloaded") {
  const resp = await page.goto(ORIGIN + route, { waitUntil: wait, timeout: 60000 });
  if (wait === "domcontentloaded") {
    await settle(page);
    await dismissCookies(page);
  }
  log.push(`${route} -> ${resp?.status()}`);
  return resp?.status();
}

async function attempt(label, work) {
  try {
    await work();
  } catch (e) {
    log.push(`FAIL ${label}: ${e.message.split("\n")[0]}`);
  }
}

async function editorStates(page, tag, suffix) {
  const shot = (name) => shoot(page, `${tag}__${name}__${suffix}`);

  await attempt("list", async () => {
    resetCovers();
    await open(page, BASE);
    await shot("list");
  });
  await attempt("edit-filled", async () => {
    await open(page, `${BASE}/sell`);
    await page
      .getByText(/Flow Field No\. 7/)
      .first()
      .waitFor({ timeout: 10000 })
      .catch(() => {});
    await shot("edit-filled");
  });
  await attempt("edit-narrow", async () => {
    await open(page, `${BASE}/about`);
    await shot("edit-narrow-warning");
  });
  await attempt("edit-empty", async () => {
    await open(page, `${BASE}/private_sales`);
    await shot("edit-empty");
  });
  await attempt("not-found", async () => {
    const status = await open(page, `${BASE}/no-such-page`);
    log.push(`not-found status ${status}`);
    await shot("not-found");
  });

  if (tag !== "editor") return;

  await attempt("error-no-picture", async () => {
    await open(page, `${BASE}/private_sales`);
    await page.getByRole("radio", { name: /object cover/i }).check({ timeout: 8000 });
    await page.getByRole("button", { name: /^save picture$/i }).click({ timeout: 8000 });
    await page.waitForTimeout(900);
    await shot("edit-error-no-picture-and-description");
  });
  await attempt("credit-lot-found", async () => {
    await open(page, `${BASE}/about`);
    await page.getByLabel(/credit lot/i).fill(SOLD);
    await page
      .getByText(/Flow Field No\. 7/)
      .first()
      .waitFor({ timeout: 10000 });
    await shot("edit-credit-lot-found");
  });
  await attempt("credit-lot-unsold", async () => {
    await open(page, `${BASE}/about`);
    await page.getByLabel(/credit lot/i).fill(UNSOLD);
    await page
      .getByText(/has sold on LAX Bid/i)
      .first()
      .waitFor({ timeout: 10000 });
    await shot("edit-credit-lot-not-sold");
    await page.getByRole("button", { name: /^save picture$/i }).click({ timeout: 8000 });
    await page.waitForTimeout(2500);
    await shot("edit-error-after-save-not-sold");
  });
  await attempt("credit-lot-missing", async () => {
    await open(page, `${BASE}/about`);
    await page.getByLabel(/credit lot/i).fill("00000000-0000-4000-8000-00000000dead");
    await page
      .getByText(/lot was not found/i)
      .first()
      .waitFor({ timeout: 10000 });
    await shot("edit-credit-lot-not-found");
  });
  await attempt("remove-dialog", async () => {
    await open(page, `${BASE}/sell`);
    await page.getByRole("button", { name: /^remove picture$/i }).click({ timeout: 8000 });
    await page.waitForTimeout(700);
    await shot("edit-remove-dialog");
  });
  await attempt("saving-and-success", async () => {
    resetCovers();
    await open(page, `${BASE}/sell`);
    await page.getByLabel(/picture description/i).fill("A flow field painting in blue and ochre");
    const hold = holdTable(7);
    await page.waitForTimeout(800);
    await page.getByRole("button", { name: /^save picture$/i }).click({ timeout: 8000 });
    await page.waitForTimeout(1500);
    await shot("edit-saving");
    await hold.done;
    await page.waitForURL((u) => u.pathname === BASE, { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(500);
    await shot("list-after-save-toast");
  });
  await attempt("loading", async () => {
    resetCovers();
    const hold = holdTable(7);
    await page.waitForTimeout(800);
    await open(page, BASE, "commit");
    await page.waitForTimeout(1800);
    await shot("loading-list");
    await hold.done;
    const second = holdTable(7);
    await page.waitForTimeout(800);
    await open(page, `${BASE}/sell`, "commit");
    await page.waitForTimeout(1800);
    await shot("loading-edit");
    await second.done;
  });
  await attempt("load-error", async () => {
    resetCovers();
    sql("alter table page_cover rename to page_cover_hidden");
    try {
      await open(page, BASE);
      await shot("list-load-error");
      await open(page, `${BASE}/sell`);
      await shot("edit-load-error");
    } finally {
      sql("alter table page_cover_hidden rename to page_cover");
    }
  });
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
      await editorStates(page, tag, `${width}-${theme}`);
    }
    await ctx.close();
  }
}

const browser = await chromium.launch();
try {
  pickLots();
  seedMedia();
  await run(browser, "admin@lax.bid", "editor");
  await run(browser, "staff-readonly@lax.bid", "readonly");
} finally {
  await browser.close();
  writeFileSync(path.join(OUT, "log.txt"), `${log.join("\n")}\n`);
  console.log(log.join("\n"));
}
