#!/usr/bin/env node
import { execFileSync, spawn, spawnSync } from "node:child_process";
/**
 * Real-page screenshots for kit PRs.
 *
 * A component harness shows a kit part in isolation; this shows it where it actually renders. Given
 * route ids it starts the Next.js app(s) in dev (or reuses one that is already listening), visits
 * each route at 1440 and 375 in light and dark, waits for fonts and the network, and writes PNGs.
 * `--compare <git-ref>` renders the same routes from a worktree of that ref as well, writes
 * before/after pairs and a per-route pixel-diff summary.
 *
 * It needs the same backing stack the browser gates use (Postgres + Redis seeded with
 * `db:seed:local`, the API on :3001, the auth app on :3003; Shop and Art also need shop-api on
 * :3011). It does not start those. A route whose backing service is down is reported as skipped
 * with the address that did not answer, never as a blank screenshot.
 *
 * Signed-in routes use only the e2e auth fixtures: the existing Playwright setup projects
 * (apps/web/e2e/auth.setup.ts, apps/account/e2e/auth.setup.ts) sign in the documented seed
 * accounts (apps/web/e2e/README.md, .github/workflows/account-e2e-pr.yml) on a local database.
 * Nothing else is ever typed into a sign-in form.
 *
 * Usage: see docs/design/real-page-shots.md or run with --help.
 */
import { createHash } from "node:crypto";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import zlib from "node:zlib";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// ---------------------------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------------------------

const VIEWPORTS = [
  { id: "1440", width: 1440, height: 900 },
  { id: "375", width: 375, height: 812 },
];
const SCHEMES = ["light", "dark"];

/** The apps a route can belong to: where they listen, how they start, and what they need. */
const APPS = {
  web: {
    pkg: "@auction/web",
    dir: "apps/web",
    port: 3000,
    // Not `pnpm dev`: that is `next dev --turbopack`, which cannot load `node:net` in
    // apps/web/instrumentation.ts. Webpack dev can.
    devArgs: (port) => ["exec", "next", "dev", "-p", String(port)],
    ready: "/",
    needs: ["http://localhost:3001/health/live", "http://localhost:3003/health/live"],
  },
  account: {
    pkg: "@auction/account",
    dir: "apps/account",
    port: 3040,
    devArgs: (port) => ["exec", "next", "dev", "-p", String(port)],
    ready: "/health/live",
    needs: [
      "http://localhost:3001/health/live",
      "http://localhost:3003/health/live",
      "http://localhost:3011/health/ready",
    ],
  },
  art: {
    pkg: "@auction/art",
    dir: "apps/art",
    port: 3050,
    devArgs: (port) => ["exec", "next", "dev", "-p", String(port)],
    ready: "/",
    needs: ["http://localhost:3011/health/ready"],
  },
  shop: {
    pkg: "@auction/shop",
    dir: "apps/shop",
    port: 3020,
    devArgs: (port) => ["exec", "next", "dev", "-p", String(port)],
    ready: "/health/live",
    needs: ["http://localhost:3011/health/ready"],
  },
};

/**
 * Seed credentials: the documented local seed accounts (apps/web/e2e/README.md and
 * account-e2e-pr.yml). They only exist on a local database marked `local`. Override with the same
 * env names the specs read.
 */
const SEED_PASSWORD = "Password123!";

/**
 * Auth roles. `web` roles are saved by apps/web/e2e/auth.setup.ts (project `setup-<role>`), the
 * account role by apps/account/e2e/auth.setup.ts. `state` is the saved Playwright storage state.
 */
const AUTH = {
  buyer: {
    app: "web",
    project: "setup-buyer",
    state: "apps/web/e2e/.auth/buyer.json",
    env: {
      PLAYWRIGHT_BUYER_EMAIL: "estate-owner@lax.bid",
      PLAYWRIGHT_BUYER_PASSWORD: SEED_PASSWORD,
    },
  },
  // An organisation owner with no buyer agents (the "no buyer agents yet" state). The setup project
  // saves its state as buyer.json, so it is moved to `state` and the buyer's own file put back.
  person: {
    app: "web",
    project: "setup-buyer",
    state: "apps/web/e2e/.auth/org-owner.json",
    savedAs: "apps/web/e2e/.auth/buyer.json",
    forceEnv: true,
    env: {
      PLAYWRIGHT_BUYER_EMAIL: "company-owner@lax.bid",
      PLAYWRIGHT_BUYER_PASSWORD: SEED_PASSWORD,
    },
  },
  // The same people with an organisation account in use: signed in as `from`, then the account is
  // opened from "Your organisations" (the app's own account switch), and that session is saved.
  northbank: {
    app: "web",
    from: "buyer",
    account: "Northbank Gallery",
    state: "apps/web/e2e/.auth/northbank.json",
  },
  "empty-org": {
    app: "web",
    from: "person",
    account: "Crowley Arts Foundation",
    state: "apps/web/e2e/.auth/empty-org.json",
  },
  staff: {
    app: "web",
    project: "setup-staff",
    state: "apps/web/e2e/.auth/staff.json",
    env: {
      PLAYWRIGHT_STAFF_EMAIL: "admin@lax.bid",
      PLAYWRIGHT_STAFF_PASSWORD: SEED_PASSWORD,
    },
  },
  collector: {
    app: "account",
    project: "setup",
    state: "apps/account/e2e/.auth/collector.json",
    env: {
      ACCOUNT_E2E_COLLECTOR_EMAIL: "collector@lax.bid",
      ACCOUNT_E2E_COLLECTOR_PASSWORD: SEED_PASSWORD,
    },
  },
};

const seeded = {
  // apps/web/e2e/helpers/auth.ts `seededStaffRoutes.lotDetail`
  adminLot: "b1000010-0000-4000-8000-000000000010",
  // Fixture rows for the picture shots (see docs/pr-evidence/kit-media-filters/README.md): a demo
  // sale with auction-day pictures and a demo lot with nine pictures.
  pictureSale: "de000000-0000-4000-8000-000000000001",
  pictureLot: "de100000-0000-4000-8000-000000000001",
};

/** Seeded legal entities staff impersonate in the Bid admin shots (the long name is a fixture). */
const IMPERSONATION = {
  short: { id: "10000000-0000-4000-8000-000000000007", name: "Northbank Gallery" },
  long: { id: "10000000-0000-4000-8000-000000000008", name: "Harbour Fine Art Holdings Ltd" },
};

/**
 * The curated route set. `resolve` picks a live record at run time (the first sale, lot or
 * product the stack lists) so the set follows whatever the stack is seeded with.
 * `setup` names an in-page step run before the shot (a dialog open, say).
 * `freshAuth` signs the fixture in again for the route (a step-up needs a sign-in under 15 minutes old).
 * `viewports` narrows the widths when a state only exists at some of them.
 */
const ROUTES = [
  // lax bid (apps/web)
  { id: "bid-home", app: "web", path: "/" },
  { id: "bid-sale", app: "web", resolve: { api: "sale" } },
  { id: "bid-lot", app: "web", resolve: { api: "lot" } },
  { id: "bid-search", app: "web", path: "/search" },
  { id: "bid-sell", app: "web", path: "/sell" },
  // Pictures, filters, pagination and sell sections (kit media/filters PR). They need the fixture
  // rows in docs/pr-evidence/kit-media-filters/README.md and `--stub-images`, because the seeded
  // pictures live on hosts a sandbox cannot reach.
  { id: "bid-sale-pictures", app: "web", path: `/sales/sale/${seeded.pictureSale}` },
  {
    id: "bid-sale-day-sheet",
    app: "web",
    path: `/sales/sale/${seeded.pictureSale}`,
    setup: "day-gallery-sheet",
  },
  { id: "bid-lot-gallery", app: "web", path: `/lot/lot/${seeded.pictureLot}` },
  {
    id: "bid-lot-gallery-sheet",
    app: "web",
    path: `/lot/lot/${seeded.pictureLot}`,
    setup: "lot-gallery-sheet",
    viewports: [VIEWPORTS[1]],
  },
  { id: "bid-sales-list", app: "web", path: "/sales", setup: "sales-filters-open" },
  {
    id: "bid-sales-pagination",
    app: "web",
    path: "/sales?tab=upcoming&page=2",
    setup: "scroll-pagination",
  },
  {
    id: "bid-sales-focus-filter",
    app: "web",
    path: "/sales",
    setup: "sales-focus-filter",
  },
  {
    id: "bid-sales-focus-pagination",
    app: "web",
    path: "/sales?tab=upcoming&page=2",
    setup: "focus-pagination",
  },
  { id: "bid-how-to-sell", app: "web", path: "/sell/how-to-sell" },
  {
    id: "bid-sell-sections",
    app: "web",
    path: "/sell/how-to-sell",
    setup: "sell-sections-open",
  },
  { id: "bid-my-bids", app: "web", path: "/bids", auth: "buyer" },
  { id: "bid-purchases", app: "web", path: "/purchases", auth: "buyer" },
  { id: "bid-settings", app: "web", path: "/settings", auth: "buyer" },
  // Onboarding (apps/web (task)/onboarding). The organisation steps need a seeded draft entity:
  // PLAYWRIGHT_ORG_ONBOARDING_ENTITY_ID, as the org-onboarding-wizard spec reads it.
  ...["type", "identity", "details", "documents", "connect"].map((step) => ({
    id: `onboarding-org-${step}`,
    app: "web",
    resolve: { orgStep: step },
    auth: "buyer",
    retryAfterSessionRefresh: true,
  })),
  {
    // The phone step-list sheet, open (the trigger only exists below the wide-desktop layout).
    id: "onboarding-org-steps-sheet",
    app: "web",
    resolve: { orgStep: "details" },
    auth: "buyer",
    setup: "org-steps-sheet",
    retryAfterSessionRefresh: true,
    viewports: [VIEWPORTS[1]],
  },
  {
    id: "onboarding-identity-verify",
    app: "web",
    path: "/onboarding/identity/verify",
    auth: "buyer",
    retryAfterSessionRefresh: true,
  },
  {
    // The intro with a featured lot (post-verify source) shows the lot chip.
    id: "onboarding-identity",
    app: "web",
    resolve: { api: "lot", path: "/onboarding/identity?source=post_verify&lot=" },
    auth: "buyer",
    retryAfterSessionRefresh: true,
  },
  // Account switcher, organisations, workspace and buyer agents (apps/web (client)). The workspace
  // routes use the seeded buyer with the "Northbank Gallery" account open; the empty state uses a
  // seeded organisation owner whose organisation has no buyer agents.
  {
    id: "workspace-account-switcher",
    app: "web",
    path: "/home",
    auth: "northbank",
    setup: "account-switcher-open",
  },
  {
    id: "workspace-account-switcher-focus",
    app: "web",
    path: "/home",
    auth: "northbank",
    setup: "account-switcher-focus",
  },
  { id: "workspace-organisations", app: "web", path: "/organisations", auth: "buyer" },
  { id: "workspace-organisation", app: "web", path: "/organisation", auth: "northbank" },
  { id: "workspace-shell", app: "web", path: "/home", auth: "northbank" },
  { id: "workspace-interests", app: "web", path: "/settings/interests", auth: "buyer" },
  { id: "workspace-no-access", app: "web", path: "/no-access?next=%2Fteam", auth: "buyer" },
  { id: "workspace-buyer-agents", app: "web", path: "/team/bidding", auth: "northbank" },
  { id: "workspace-buyer-agents-empty", app: "web", path: "/team/bidding", auth: "empty-org" },
  // lax account (apps/account)
  { id: "account-overview", app: "account", path: "/account", auth: "collector" },
  { id: "account-security", app: "account", path: "/account/security", auth: "collector" },
  { id: "account-profile", app: "account", path: "/account/profile", auth: "collector" },
  // Bid admin (apps/web /admin, staff fixture)
  { id: "admin-list", app: "web", path: "/admin/lots", auth: "staff" },
  { id: "admin-record", app: "web", path: `/admin/lots/${seeded.adminLot}`, auth: "staff" },
  {
    // The lot list's filter sheet, as apps/web/e2e/admin-visual-cases.ts opens it. The Filter
    // button only exists below the wide-desktop layout, so this one is shot at 1023 and 375.
    id: "admin-dialog",
    app: "web",
    path: "/admin/lots",
    auth: "staff",
    setup: "admin-lot-filters",
    viewports: [{ id: "1023", width: 1023, height: 900 }, VIEWPORTS[1]],
  },
  // Bid admin: the impersonation bar, the paddle change and the buyer-agent limit (BA2). They need
  // the seeded demo data (`db:seed:demo-full`); the paddle refusal also needs paddle 152 held in
  // that sale by another bidder (see docs/pr-evidence/ba2-admin/README.md for the fixture rows).
  {
    id: "admin-impersonation-short",
    app: "web",
    path: `/admin/legal-entities/${IMPERSONATION.short.id}`,
    auth: "staff",
    freshAuth: true,
    setup: "impersonate-short",
  },
  {
    id: "admin-impersonation-long",
    app: "web",
    path: `/admin/legal-entities/${IMPERSONATION.long.id}`,
    auth: "staff",
    freshAuth: true,
    setup: "impersonate-long",
  },
  {
    id: "admin-impersonation-focus-view",
    app: "web",
    path: `/admin/legal-entities/${IMPERSONATION.long.id}`,
    auth: "staff",
    freshAuth: true,
    setup: "impersonate-focus-view",
  },
  {
    id: "admin-impersonation-focus-end",
    app: "web",
    path: `/admin/legal-entities/${IMPERSONATION.long.id}`,
    auth: "staff",
    freshAuth: true,
    setup: "impersonate-focus-end",
  },
  {
    id: "admin-impersonation-end-confirm",
    app: "web",
    path: `/admin/legal-entities/${IMPERSONATION.short.id}`,
    auth: "staff",
    freshAuth: true,
    setup: "impersonate-end-confirm",
  },
  {
    id: "admin-paddle-taken",
    app: "web",
    path: "/admin/sales/de000000-0000-4000-8000-000000000002/registrations",
    auth: "staff",
    freshAuth: true,
    setup: "paddle-taken",
  },
  {
    id: "admin-buyer-agent-invalid-limit",
    app: "web",
    path: `/admin/legal-entities/${IMPERSONATION.short.id}/buyer-agents`,
    auth: "staff",
    freshAuth: true,
    setup: "buyer-agent-invalid-limit",
  },
  // lax shop (apps/shop) and lax art (apps/art)
  { id: "shop-home", app: "shop", path: "/" },
  {
    id: "shop-product",
    app: "shop",
    resolve: { links: { from: "/artworks", prefix: "/artworks/" } },
  },
  { id: "art-home", app: "art", path: "/" },
  {
    id: "art-product",
    app: "art",
    resolve: { links: { from: "/artworks", prefix: "/artworks/" } },
  },
];

// ---------------------------------------------------------------------------------------------
// Arguments
// ---------------------------------------------------------------------------------------------

const HELP = `Real-page screenshots for kit PRs.

  node scripts/real-page-shots.mjs [--routes id,id | --set default] [--out dir] [--compare <git-ref>]

Options
  --routes <ids>      Comma-separated route ids (see --list). Default: the whole curated set.
  --list              Print the route ids and exit.
  --out <dir>         Output directory. Default: a new folder under the system temp directory
                      (the path is printed). Never commit the PNGs to the PR branch.
  --compare <ref>     Also render the same routes from a worktree of <ref> ("before"); the working
                      tree is "after". Writes before/, after/ and summary.md / summary.json.
  --scale <n>         Device scale factor. Default 1.
  --widths <ids>      Restrict widths, e.g. 1440 or 375. Default: both.
  --schemes <list>    light, dark or light,dark. Default: both.
  --no-start          Only use servers that are already listening; never start one.
  --chromium <path>   Chromium executable. Default: LAX_SHOTS_CHROMIUM, then Playwright's own.
  --keep-worktree     Keep the --compare worktree afterwards.
  --stub-images       Answer every picture request (the image optimiser and the seeded picture
                      hosts) in the browser with a generated fixture picture, so shots show pictures
                      where the hosts cannot be reached. The set has a near-black, a near-white and
                      mid-tone pictures; the same URL always gets the same one, before and after.
  --help              This text.

Run the backing stack first (Postgres + Redis seeded with db:seed:local, API :3001, auth :3003,
and shop-api :3011 for Shop, Art and Account). Environment is the one the e2e gates use.`;

let parsed;
try {
  parsed = parseArgs({
    options: {
      routes: { type: "string" },
      set: { type: "string", default: "default" },
      list: { type: "boolean", default: false },
      out: { type: "string" },
      compare: { type: "string" },
      scale: { type: "string", default: "1" },
      widths: { type: "string" },
      schemes: { type: "string" },
      "no-start": { type: "boolean", default: false },
      chromium: { type: "string" },
      "keep-worktree": { type: "boolean", default: false },
      "stub-images": { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
  });
} catch (err) {
  console.error(`real-page-shots: ${err.message}\n\n${HELP}`);
  process.exit(2);
}
const args = parsed.values;

if (args.help) {
  console.log(HELP);
  process.exit(0);
}
if (args.list) {
  for (const r of ROUTES) {
    console.log(
      `${r.id.padEnd(18)} ${r.app.padEnd(8)} ${(r.auth ?? "signed-out").padEnd(10)} ${r.path ?? "(resolved at run time)"}`,
    );
  }
  process.exit(0);
}
if (args.set !== "default") {
  console.error(`Unknown --set "${args.set}". Only "default" exists.`);
  process.exit(2);
}

const wanted = args.routes
  ? args.routes
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  : ROUTES.map((r) => r.id);
for (const id of wanted) {
  if (!ROUTES.some((r) => r.id === id)) {
    console.error(`Unknown route id "${id}". Run with --list.`);
    process.exit(2);
  }
}
const routes = ROUTES.filter((r) => wanted.includes(r.id));
const widthFilter = args.widths ? args.widths.split(",").map((s) => s.trim()) : null;
const schemes = args.schemes ? args.schemes.split(",").map((s) => s.trim()) : SCHEMES;
for (const s of schemes) {
  if (!SCHEMES.includes(s)) {
    console.error(`Invalid --schemes value "${s}". Use ${SCHEMES.join(", ")} or a comma list.`);
    process.exit(2);
  }
}
const scale = Number(args.scale);
if (!Number.isFinite(scale) || scale <= 0) {
  console.error(`Invalid --scale "${args.scale}". Use a positive number, e.g. 1 or 2.`);
  process.exit(2);
}
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const outDir = path.resolve(args.out ?? path.join(os.tmpdir(), "real-page-shots", stamp));

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------

const log = (...m) => console.log("[real-page-shots]", ...m);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** True when something accepts connections on the port (a cold dev server may be slow to answer). */
function isListening(port) {
  return new Promise((resolve) => {
    const sock = net.connect({ port, host: "127.0.0.1" });
    const done = (v) => {
      sock.destroy();
      resolve(v);
    };
    sock.setTimeout(1500, () => done(false));
    sock.on("connect", () => done(true));
    sock.on("error", () => done(false));
  });
}

async function reachable(url, ms = 4000) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(ms), redirect: "manual" });
    return res.status > 0 && res.status < 500;
  } catch {
    return false;
  }
}

/** Loads Playwright from apps/web (the version the repo's specs run). */
async function loadPlaywright(root) {
  const req = createRequire(path.join(root, "apps/web/package.json"));
  return req("@playwright/test");
}

function chromiumPath() {
  return args.chromium ?? process.env.LAX_SHOTS_CHROMIUM ?? undefined;
}

/** Ensures a saved sign-in exists for a role by running the repo's own e2e setup project. */
const failedRoles = new Map();

async function ensureAuthState(role) {
  if (failedRoles.has(role)) throw failedRoles.get(role);
  try {
    return AUTH[role].from ? await openAccountFixture(role) : signInFixture(role);
  } catch (err) {
    failedRoles.set(role, err); // one failed sign-in per run, not one per route
    throw err;
  }
}

function signInFixture(role) {
  const def = AUTH[role];
  const file = path.join(repoRoot, def.state);
  if (existsSync(file)) return file;
  log(`signing in the "${role}" e2e fixture through ${def.app}'s setup project`);
  const cwd = path.join(repoRoot, "apps", def.app);
  const env = {
    ...process.env,
    PLAYWRIGHT_E2E: "1",
    PLAYWRIGHT_KEEP_AUTH_STATE: "1",
    ...Object.fromEntries(Object.entries(def.env).filter(([k]) => def.forceEnv || !process.env[k])),
  };
  // A role whose setup saves under another role's name keeps that role's own file safe meanwhile.
  const saved = def.savedAs ? path.join(repoRoot, def.savedAs) : null;
  const keep = saved && existsSync(saved) ? readFileSync(saved) : null;
  if (saved) rmSync(saved, { force: true });
  const spec = "e2e/auth.setup.ts";
  spawnSync("node", [path.join(repoRoot, "scripts/ci/flush-auth-rate-limits.mjs")], {
    stdio: "ignore",
    env,
  });
  const r = spawnSync(
    "pnpm",
    [
      "exec",
      "playwright",
      "test",
      spec,
      `--project=${def.project}`,
      "--reporter=line",
      "--trace",
      "off",
    ],
    { cwd, env, stdio: "inherit" },
  );
  if (saved) {
    if (existsSync(saved)) writeFileSync(file, readFileSync(saved));
    if (keep) writeFileSync(saved, keep);
    else rmSync(saved, { force: true });
  }
  // The staff setup project saves staff.json first and then signs in two extra sessions; a failure
  // in those later steps still leaves a good primary state, so judge by the file, not the exit code.
  if (!existsSync(file)) {
    throw new Error(
      `sign-in fixture "${role}" failed (see output above); no state at ${def.state}`,
    );
  }
  if (r.status !== 0)
    log(`warning: the "${role}" setup project exited ${r.status} after saving ${def.state}`);
  if (def.app === "web") forceHttpCookies(file);
  return file;
}

/**
 * Signs in a role as `from`, then opens `account` from "Your organisations" in a browser, exactly as
 * a person would, and saves that session. Nothing in the session code is touched: this only uses
 * the app's own account switch.
 */
async function openAccountFixture(role) {
  const def = AUTH[role];
  const file = path.join(repoRoot, def.state);
  if (existsSync(file)) return file;
  const from = await ensureAuthState(def.from);
  const { chromium } = await loadPlaywright(repoRoot);
  const base = `http://localhost:${APPS[def.app].port}`;
  log(`opening "${def.account}" for the "${role}" fixture`);
  const browser = await chromium.launch({ executablePath: chromiumPath() });
  try {
    const ctx = await browser.newContext({ baseURL: base, storageState: from });
    const page = await ctx.newPage();
    await page.goto("/organisations", { waitUntil: "domcontentloaded", timeout: 180_000 });
    await page
      .getByRole("link", { name: new RegExp(`^Open, ${def.account}`) })
      .click({ timeout: 120_000 });
    await page.waitForURL((url) => url.pathname === "/home", { timeout: 120_000 });
    await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => {});
    mkdirSync(path.dirname(file), { recursive: true });
    await ctx.storageState({ path: file });
  } finally {
    await browser.close();
  }
  return file;
}

/**
 * Same fix-up scripts/ci/prepare-e2e-auth-states.mjs applies: the Bid session cookie is saved as
 * Secure and `__Host-`, which a plain-HTTP localhost context cannot hold.
 */
function forceHttpCookies(file) {
  const state = JSON.parse(readFileSync(file, "utf8"));
  const origin = (process.env.WEB_ORIGIN ?? "http://localhost:3000").replace(/\/+$/, "");
  const expires = Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60;
  state.cookies = (state.cookies ?? []).filter((c) => c.name !== "__Host-lax_device");
  for (const c of state.cookies) {
    c.secure = false;
    if (/^(?:__Host-)?lax-bid-session$/.test(c.name)) {
      c.name = "lax-bid-session";
      c.httpOnly = true;
      c.sameSite = "Lax";
      c.expires = expires;
      c.url = origin;
      c.domain = undefined;
      c.path = undefined;
      continue;
    }
    if (!c.path) c.path = "/";
    if (typeof c.domain === "string") c.domain = c.domain.replace(/^\./, "");
  }
  writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`);
}

// ---------------------------------------------------------------------------------------------
// Servers
// ---------------------------------------------------------------------------------------------

const started = []; // { app, child }

async function startApp(name, root) {
  const app = APPS[name];
  const base = `http://localhost:${app.port}`;
  if (await isListening(app.port)) {
    log(`${name}: reusing the server already on :${app.port}`);
    return { base, reused: true };
  }
  if (args["no-start"]) return { base, error: `nothing is listening on :${app.port} (--no-start)` };
  log(`${name}: starting next dev on :${app.port} from ${path.relative(repoRoot, root) || "."}`);
  const logFile = path.join(os.tmpdir(), `real-page-shots-${name}-${process.pid}.log`);
  const out = openSync(logFile, "w");
  const child = spawn("pnpm", ["--filter", app.pkg, ...app.devArgs(app.port)], {
    cwd: root,
    env: { ...process.env, PORT: String(app.port), NEXT_TELEMETRY_DISABLED: "1" },
    stdio: ["ignore", out, out],
    detached: true,
  });
  started.push({ name, child, fd: out });
  const deadline = Date.now() + 240_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) return { base, error: `next dev exited early, see ${logFile}` };
    if (await reachable(base + app.ready, 120_000)) return { base, reused: false, logFile };
    await sleep(1500);
  }
  return { base, error: `next dev did not answer within 240s, see ${logFile}` };
}

function stopStarted() {
  for (const { name, child, fd } of started.splice(0)) {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      /* already gone */
    }
    try {
      closeSync(fd);
    } catch {
      /* already closed */
    }
    log(`${name}: stopped the server this run started`);
  }
}

/** Path of the temp --compare worktree this run created; set before any install or build. */
let worktreePath = null;

function removeWorktree() {
  if (!worktreePath || args["keep-worktree"]) return;
  const dir = worktreePath;
  worktreePath = null;
  spawnSync("git", ["worktree", "remove", "--force", dir], { cwd: repoRoot, stdio: "ignore" });
  rmSync(dir, { recursive: true, force: true });
  spawnSync("git", ["worktree", "prune"], { cwd: repoRoot, stdio: "ignore" });
}

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    stopStarted();
    removeWorktree();
    process.exit(130);
  });
}

async function waitPortFree(port) {
  for (let i = 0; i < 40; i++) {
    if (!(await isListening(port))) return;
    await sleep(500);
  }
  throw new Error(`:${port} is still busy`);
}

// ---------------------------------------------------------------------------------------------
// Route resolution
// ---------------------------------------------------------------------------------------------

async function resolveRoute(route, baseByApp) {
  if (route.path) return route.path;
  const api =
    process.env.PLAYWRIGHT_API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
  if (route.resolve?.api === "sale") {
    const body = await (await fetch(`${api}/sales?limit=50`)).json();
    const row = (body.data ?? []).find((r) => r.sale?.status === "active") ?? body.data?.[0];
    if (!row) throw new Error("the API lists no sales");
    return `/sales/sale/${row.sale.id}`;
  }
  if (route.resolve?.orgStep) {
    const entityId = process.env.PLAYWRIGHT_ORG_ONBOARDING_ENTITY_ID;
    if (!entityId) throw new Error("PLAYWRIGHT_ORG_ONBOARDING_ENTITY_ID is not set");
    return `/onboarding/organisation/step/${route.resolve.orgStep}?entityId=${encodeURIComponent(entityId)}`;
  }
  if (route.resolve?.api === "lot") {
    const body = await (await fetch(`${api}/lots?limit=50`)).json();
    const row = (body.data ?? []).find((r) => r.status === "active") ?? body.data?.[0];
    if (!row) throw new Error("the API lists no lots");
    if (route.resolve.path) return `${route.resolve.path}${encodeURIComponent(row.id)}`;
    return `/lot/lot/${row.id}`;
  }
  if (route.resolve?.links) {
    const { from, prefix } = route.resolve.links;
    const html = await (
      await fetch(baseByApp[route.app] + from, { signal: AbortSignal.timeout(180_000) })
    ).text();
    const re = new RegExp(`href="(${prefix.replace(/\//g, "\\/")}[^"/?#]+)"`, "g");
    const m = re.exec(html);
    if (!m) throw new Error(`no link starting ${prefix} on ${from}`);
    return m[1];
  }
  throw new Error("route has neither a path nor a resolver");
}

// ---------------------------------------------------------------------------------------------
// Capture
// ---------------------------------------------------------------------------------------------

const QUIET_CSS = `
  *, *::before, *::after { animation-duration: 0s !important; animation-delay: 0s !important;
    transition-duration: 0s !important; transition-delay: 0s !important; scroll-behavior: auto !important;
    caret-color: transparent !important; }
  nextjs-portal, [data-nextjs-toast], [data-next-badge-root] { display: none !important; }
  /* The TanStack Query devtools button (dev builds only), and the fixed box that holds it. */
  .tsqd-parent-container, .tsqd-open-btn-container, [aria-label="Open Tanstack query devtools"], div:has(> .tsqd-parent-container) { display: none !important; }
`;

const impersonationBar = (page) =>
  page.getByRole("status").filter({ hasText: /^\s*Impersonating/ });

/** Ends any impersonation in progress, through the bar's own confirmation. */
async function endImpersonation(page) {
  await page.getByRole("button", { name: "End now" }).first().click();
  const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
  await dialog.getByRole("button", { name: "End now" }).click();
  await impersonationBar(page).waitFor({ state: "detached", timeout: 30_000 });
}

/** Leaves the page showing the impersonation bar for `entity`, starting it as staff would. */
async function impersonate(page, entity) {
  const bar = impersonationBar(page);
  if (await bar.isVisible().catch(() => false)) {
    if ((await bar.innerText()).includes(entity.name)) return;
    await endImpersonation(page);
  }
  const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
  // A dev build hydrates late (a cold compile can take a minute) and an early click does nothing,
  // so press the button again until the confirmation opens.
  for (let attempt = 0; attempt < 12; attempt++) {
    await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await page
      .getByRole("button", { name: /^impersonate$/i })
      .first()
      .click();
    if (await dialog.isVisible({ timeout: 8000 }).catch(() => false)) break;
  }
  await dialog.getByRole("button", { name: /^impersonate .+/i }).click();
  await page
    .waitForURL((url) => !url.pathname.startsWith("/admin/legal-entities"), {
      timeout: 240_000,
    })
    .catch(async (err) => {
      const said = await dialog.innerText().catch(() => "no dialog");
      throw new Error(
        `impersonation did not start: ${said.replace(/\s+/g, " ").slice(0, 200)} (${err.message.split("\n")[0]})`,
      );
    });
  await page.goto(`/admin/legal-entities/${entity.id}`, { waitUntil: "domcontentloaded" });
  await bar.waitFor({ state: "visible", timeout: 60_000 });
  await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => {});
  await dismissCookieBanner(page);
  await page.waitForTimeout(600);
}

/** Clicks until `appears` is visible: a dev build can still be hydrating when the first click lands. */
async function clickUntil(page, target, appears) {
  for (let attempt = 0; attempt < 12; attempt++) {
    await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await target.click();
    if (await appears.isVisible({ timeout: 6000 }).catch(() => false)) return;
  }
  throw new Error("the control did not open what it opens");
}

/** Tab from the top of the page until the bar's control is focused, as a keyboard user would. */
async function tabTo(page, name) {
  await page.evaluate(
    () => document.activeElement instanceof HTMLElement && document.activeElement.blur(),
  );
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press("Tab");
    const here = await page.evaluate(() => document.activeElement?.textContent?.trim() ?? "");
    if (here === name) return;
  }
  throw new Error(`could not Tab to "${name}"`);
}

/** Opens the sales filter sheet where the rail is not on the page (below the wide layout). */
async function openSalesFilterSheet(page) {
  const open = page
    .getByRole("button", { name: /^filters?\b/i })
    .locator("visible=true")
    .first();
  if (await open.isVisible({ timeout: 3000 }).catch(() => false)) {
    await clickUntil(page, open, page.getByRole("dialog"));
  }
}

/**
 * Puts keyboard focus on `target` the way a keyboard user arrives: Shift+Tab away from it, then Tab
 * back, so its `:focus-visible` ring shows.
 */
async function asKeyboard(page, target) {
  await target.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await target.scrollIntoViewIfNeeded();
}

/** Opens the account switcher: the sidebar card on wide screens, More then the account row on a phone. */
async function openAccountSwitcher(page) {
  const rows = page.locator('[data-testid^="switch-account-"]');
  const sidebar = page.getByTestId("account-switcher");
  if (await sidebar.isVisible().catch(() => false)) {
    await clickUntil(page, sidebar, rows.first());
  } else {
    const more = page.getByRole("button", { name: "More", exact: true });
    const row = page.getByRole("dialog", { name: "More" }).getByRole("button", {
      name: /Switch account$/,
    });
    await clickUntil(page, more, row);
    await row.click();
    await rows.first().waitFor({ state: "visible", timeout: 20_000 });
  }
  await page.waitForTimeout(500);
}

const SETUPS = {
  "account-switcher-open": openAccountSwitcher,
  /** The switcher open and a row reached with the Tab key, so its focus-visible ring shows. */
  async "account-switcher-focus"(page) {
    await openAccountSwitcher(page);
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      const onRow = await page.evaluate(
        () =>
          document.activeElement?.getAttribute("data-testid")?.startsWith("switch-account-") ??
          false,
      );
      if (onRow) {
        // Past the account in use, to one the person can switch to.
        if (
          await page.evaluate(() => document.activeElement?.getAttribute("aria-current") !== "true")
        )
          return;
      }
    }
    throw new Error("could not Tab to an account row");
  },
  async "day-gallery-sheet"(page) {
    const view = page
      .getByRole("button", { name: /view all/i })
      .locator("visible=true")
      .first();
    await clickUntil(page, view, page.getByRole("dialog"));
  },
  async "lot-gallery-sheet"(page) {
    const view = page
      .getByRole("button", { name: /view all \d+ images/i })
      .locator("visible=true")
      .first();
    await clickUntil(page, view, page.getByRole("dialog"));
  },
  async "sales-filters-open"(page) {
    await openSalesFilterSheet(page);
    // One of the collapsed groups opened, so the shot shows an open and a closed group.
    await page
      .getByText("Department", { exact: true })
      .locator("visible=true")
      .first()
      .click()
      .catch(() => {});
    await page.waitForTimeout(300);
  },
  async "scroll-pagination"(page) {
    await page
      .getByRole("navigation", { name: /pagination/i })
      .scrollIntoViewIfNeeded({ timeout: 15_000 });
    await page.evaluate(() => window.scrollBy(0, 200));
  },
  async "sales-focus-filter"(page) {
    await openSalesFilterSheet(page);
    await asKeyboard(
      page,
      page.getByText("Department", { exact: true }).locator("visible=true").first(),
    );
    await page.waitForTimeout(200);
  },
  async "focus-pagination"(page) {
    const nav = page.getByRole("navigation", { name: /pagination/i });
    await nav.scrollIntoViewIfNeeded({ timeout: 15_000 });
    await page.evaluate(() => window.scrollBy(0, 200));
    await asKeyboard(page, nav.getByRole("link", { name: /next/i }).first());
    await page.waitForTimeout(200);
  },
  async "sell-sections-open"(page) {
    for (const text of ["Watches & clocks", /^Step 1/]) {
      await page.getByText(text).locator("visible=true").first().click();
    }
    await page.getByText("Watches & clocks").first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
  },
  "impersonate-short": (page) => impersonate(page, IMPERSONATION.short),
  "impersonate-long": (page) => impersonate(page, IMPERSONATION.long),
  async "impersonate-focus-view"(page) {
    await impersonate(page, IMPERSONATION.long);
    await tabTo(page, "View as client");
  },
  async "impersonate-focus-end"(page) {
    await impersonate(page, IMPERSONATION.long);
    await tabTo(page, "End now");
  },
  async "impersonate-end-confirm"(page) {
    await impersonate(page, IMPERSONATION.short);
    await page.getByRole("button", { name: "End now" }).first().click();
    await page
      .getByRole("alertdialog")
      .or(page.getByRole("dialog"))
      .getByText("End impersonation?")
      .waitFor({ state: "visible", timeout: 15_000 });
  },
  /** Assigns paddle 152 (held by another bidder in this sale) to a bidder with no paddle. */
  async "paddle-taken"(page) {
    // A table row on wide screens, a list item on narrow ones: the nearest block with a button.
    const row = page
      .getByText("Thomas Avery")
      .locator("visible=true")
      .first()
      .locator("xpath=ancestor::*[.//button][1]");
    await clickUntil(
      page,
      row.getByRole("button").last(),
      page.getByRole("menuitem", { name: "Assign paddle" }),
    );
    await page.getByRole("menuitem", { name: "Assign paddle" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("radio", { name: "Choose a number" }).click();
    await dialog.getByLabel("Paddle number").fill("152");
    await dialog.getByRole("button", { name: "Assign paddle" }).click();
    await dialog.getByText(/already used in this sale/).waitFor({ timeout: 20_000 });
    // Where focus lands once the refusal has arrived (the field, after this change).
    await page.waitForTimeout(1200);
  },
  /** Types an amount that does not read as pounds into the buyer-agent bid limit and submits. */
  async "buyer-agent-invalid-limit"(page) {
    const dialog = page.getByRole("dialog");
    await clickUntil(
      page,
      page.getByRole("button", { name: "Authorise buyer agent" }).first(),
      dialog,
    );
    await dialog.getByRole("combobox").first().click();
    await page.getByRole("option").first().click();
    await dialog.getByLabel(/^Bid limit/).fill("5k");
    await dialog.getByRole("button", { name: "Authorise" }).click();
    await page.waitForTimeout(2500);
  },
  /** Opens the organisation onboarding phone step-list sheet. */
  async "org-steps-sheet"(page) {
    const trigger = page.getByRole("button", { name: "Open all steps" });
    await trigger.waitFor({ state: "visible", timeout: 30_000 });
    const dialog = page.getByRole("dialog");
    // A dev build hydrates late, so press again until the sheet opens.
    for (let attempt = 0; attempt < 12; attempt++) {
      await trigger.click();
      const opened = await dialog
        .waitFor({ state: "visible", timeout: 4000 })
        .then(() => true)
        .catch(() => false);
      if (opened) break;
      await page.waitForTimeout(1500);
    }
    await dialog.waitFor({ state: "visible", timeout: 15_000 });
    await page.waitForTimeout(800);
  },
  /** Opens the Bid admin lot list's filter sheet (as admin-pages-visual.spec.ts does). */
  async "admin-lot-filters"(page) {
    const filters = page.getByRole("button", { name: /^filter\b/i });
    await filters.waitFor({ state: "visible", timeout: 30_000 });
    await filters.click();
    await page
      .getByRole("dialog")
      .filter({ hasText: /apply filters/i })
      .waitFor({ state: "visible", timeout: 15_000 });
  },
};

async function dismissCookieBanner(page) {
  const banner = page.getByRole("region", { name: /^cookies$/i });
  const reject = banner.getByRole("button", { name: /reject all/i });
  if (await reject.isVisible().catch(() => false)) {
    await reject.click().catch(() => {});
    await banner.waitFor({ state: "hidden", timeout: 5000 }).catch(() => {});
  }
}

async function settle(page) {
  await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => {});
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
  // Lazy pictures: walk the page once so below-the-fold images request, then wait for them.
  await page
    .evaluate(async () => {
      const h = document.documentElement.scrollHeight;
      for (let y = 0; y < h; y += window.innerHeight) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 60));
      }
      window.scrollTo(0, 0);
      await Promise.all(
        [...document.images]
          .filter((i) => !i.complete)
          .map(
            (i) =>
              new Promise((r) => {
                i.onload = i.onerror = r;
                setTimeout(r, 8000);
              }),
          ),
      );
    })
    .catch(() => {});
  await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
  await dismissCookieBanner(page);
  await page.waitForTimeout(400);
}

/**
 * Fixture pictures for `--stub-images`: plain gradients, so a shot has no real photograph in it.
 * The set holds the darkest and the lightest picture a caption can sit on, and mid-tones between.
 */
const FIXTURE_PALETTES = [
  [
    [8, 8, 10],
    [40, 42, 46],
  ], // near black
  [
    [250, 250, 248],
    [226, 226, 222],
  ], // near white
  [
    [188, 120, 84],
    [92, 52, 40],
  ], // warm
  [
    [70, 110, 150],
    [24, 40, 70],
  ], // cool
  [
    [150, 160, 120],
    [70, 84, 60],
  ], // green
  [
    [120, 120, 128],
    [200, 200, 206],
  ], // grey
];
const fixtureCache = new Map();
function fixturePicture(index) {
  const hit = fixtureCache.get(index);
  if (hit) return hit;
  const [a, b] = FIXTURE_PALETTES[index];
  const w = 640;
  const h = 800;
  // A PNG written by hand (filter 0, RGB) so the shots need no image package.
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1);
    for (let x = 0; x < w; x++) {
      const t = (y / h) * 0.75 + (x / w) * 0.25;
      for (let c = 0; c < 3; c++) raw[row + 1 + x * 3 + c] = Math.round(a[c] + (b[c] - a[c]) * t);
    }
  }
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, "ascii");
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
    return Buffer.concat([head, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const buf = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  fixtureCache.set(index, buf);
  return buf;
}
const PICTURE_HOSTS =
  /^(images\.unsplash\.com|.*\.digitaloceanspaces\.com|media\.lax\.bid|test(-media)?\.lax\.bid|lh3\.googleusercontent\.com)$/;
async function stubPictures(ctx) {
  await ctx.route(
    (u) => PICTURE_HOSTS.test(u.hostname) || u.pathname === "/_next/image",
    async (r) => {
      const u = new URL(r.request().url());
      const source = u.pathname === "/_next/image" ? (u.searchParams.get("url") ?? "") : u.href;
      if (u.pathname === "/_next/image" && source.startsWith("/")) return r.continue();
      const digest = createHash("sha1")
        .update(source.replace(/[?#].*$/, ""))
        .digest();
      await r.fulfill({
        status: 200,
        contentType: "image/png",
        headers: { "cache-control": "no-store" },
        body: fixturePicture(digest[0] % FIXTURE_PALETTES.length),
      });
    },
  );
}

async function capture({ chromium, route, url, baseURL, stateFile, side }) {
  const results = [];
  const browser = await chromium.launch({ executablePath: chromiumPath() });
  try {
    for (const vp of route.viewports ?? VIEWPORTS) {
      if (widthFilter && !widthFilter.includes(vp.id)) continue;
      for (const scheme of schemes) {
        const name = `${route.id}__${vp.id}-${scheme}.png`;
        const rel = side ? path.join(side, name) : name;
        const ctx = await browser.newContext({
          baseURL,
          viewport: { width: vp.width, height: vp.height },
          deviceScaleFactor: scale,
          colorScheme: scheme,
          reducedMotion: "reduce",
          ...(stateFile ? { storageState: stateFile } : {}),
        });
        await ctx.addCookies([{ name: "lax_theme", value: scheme, url: baseURL }]);
        if (args["stub-images"]) await stubPictures(ctx);
        const page = await ctx.newPage();
        const entry = { route: route.id, side: side ?? "shot", width: vp.id, scheme, file: rel };
        try {
          const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 180_000 });
          const checkLanded = (r) => {
            const here = new URL(page.url());
            if (/\/(login|sign-in)(\?|$)/.test(here.pathname + here.search)) {
              throw new Error(
                `redirected to sign-in (${page.url()}): the saved fixture session was not accepted`,
              );
            }
            if (r && r.status() >= 500) throw new Error(`HTTP ${r.status()}`);
          };
          checkLanded(res);
          // A saved session the app has since refreshed signs in again on the first visit and lands
          // on the home page instead of the route; the session is fresh now, so ask once more.
          if (
            route.retryAfterSessionRefresh &&
            new URL(page.url()).pathname !== new URL(url).pathname
          ) {
            const retry = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 180_000 });
            checkLanded(retry);
            if (new URL(page.url()).pathname !== new URL(url).pathname) {
              throw new Error(
                `landed on ${new URL(page.url()).pathname}, not ${new URL(url).pathname}`,
              );
            }
          }
          await page.addStyleTag({ content: QUIET_CSS });
          await settle(page);
          if (route.setup) await SETUPS[route.setup](page);
          await page.addStyleTag({ content: QUIET_CSS });
          await page.waitForTimeout(300);
          // Next's dev badge lives in a shadow root that stylesheets do not reach; drop it.
          await page.evaluate(() => {
            for (const e of document.querySelectorAll("nextjs-portal")) e.remove();
          });
          const file = path.join(outDir, rel);
          mkdirSync(path.dirname(file), { recursive: true });
          // `style` reaches into shadow roots, where Next's dev badge lives.
          await page.screenshot({ path: file, fullPage: !route.setup, style: QUIET_CSS });
          entry.ok = true;
        } catch (err) {
          entry.ok = false;
          entry.error = String(err.message ?? err)
            .split("\n")[0]
            .slice(0, 300);
        }
        await ctx.close();
        log(
          `${entry.ok ? "ok  " : "FAIL"} ${side ? `${side}/` : ""}${name}${entry.ok ? "" : ` — ${entry.error}`}`,
        );
        results.push(entry);
      }
    }
  } finally {
    await browser.close();
  }
  return results;
}

/** One full pass over the routes from `root` (the repo, or a worktree of a ref). */
async function pass(root, side) {
  // Always the main checkout's Playwright: it cannot be required from two installs in one process.
  const { chromium } = await loadPlaywright(repoRoot);
  const results = [];
  const skipped = [];
  const byApp = new Map();
  for (const r of routes) byApp.set(r.app, [...(byApp.get(r.app) ?? []), r]);

  const bases = {};
  for (const [appName, appRoutes] of byApp) {
    const app = APPS[appName];
    const down = [];
    for (const u of app.needs) if (!(await reachable(u))) down.push(u);
    if (down.length) {
      for (const r of appRoutes)
        skipped.push({ route: r.id, reason: `backing service not answering: ${down.join(", ")}` });
      continue;
    }
    const srv = await startApp(appName, root);
    if (srv.error) {
      log(`${appName}: ${srv.error}`);
      for (const r of appRoutes) skipped.push({ route: r.id, reason: srv.error });
      continue;
    }
    bases[appName] = srv.base;
    for (const route of appRoutes) {
      try {
        let stateFile;
        if (route.auth) {
          // A route that needs a recent sign-in (staff step-up allows 15 minutes) signs in again.
          if (route.freshAuth) rmSync(path.join(repoRoot, AUTH[route.auth].state), { force: true });
          stateFile = await ensureAuthState(route.auth);
        }
        const p = await resolveRoute(route, bases);
        const url = srv.base + p;
        results.push(
          ...(await capture({ chromium, route, url, baseURL: srv.base, stateFile, side })),
        );
      } catch (err) {
        skipped.push({
          route: route.id,
          reason: String(err.message ?? err)
            .split("\n")[0]
            .slice(0, 300),
        });
        log(`SKIP ${route.id} — ${err.message}`);
      }
    }
    if (!srv.reused) {
      const mine = started.filter((s) => s.name === appName);
      for (const s of mine) {
        try {
          process.kill(-s.child.pid, "SIGTERM");
        } catch {
          /* gone */
        }
      }
      started.splice(0, started.length, ...started.filter((s) => s.name !== appName));
      await waitPortFree(app.port).catch(() => {});
    }
  }
  return { results, skipped };
}

// ---------------------------------------------------------------------------------------------
// Compare
// ---------------------------------------------------------------------------------------------

function loadPngjs() {
  // pngjs is in pnpm-lock.yaml as a transitive dependency; it is not a direct dependency, so find
  // the copy pnpm installed rather than adding a package to the lockfile.
  try {
    const store = path.join(repoRoot, "node_modules/.pnpm");
    const dir = readdirSync(store).find((d) => d.startsWith("pngjs@"));
    if (dir) return createRequire(import.meta.url)(path.join(store, dir, "node_modules/pngjs"));
  } catch {
    /* fall through */
  }
  return null;
}

/** Share of pixels that differ at all (any channel off by more than a small tolerance). */
function diffPercent(PNG, beforeFile, afterFile) {
  const a = PNG.sync.read(readFileSync(beforeFile));
  const b = PNG.sync.read(readFileSync(afterFile));
  const w = Math.max(a.width, b.width);
  const h = Math.max(a.height, b.height);
  let diff = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x >= a.width || x >= b.width || y >= a.height || y >= b.height) {
        diff++;
        continue;
      }
      const i = (y * a.width + x) * 4;
      const j = (y * b.width + x) * 4;
      const d =
        Math.abs(a.data[i] - b.data[j]) +
        Math.abs(a.data[i + 1] - b.data[j + 1]) +
        Math.abs(a.data[i + 2] - b.data[j + 2]);
      if (d > 24) diff++;
    }
  }
  return {
    percent: (diff / (w * h)) * 100,
    sizeChanged: a.width !== b.width || a.height !== b.height,
    a,
    b,
  };
}

function sha(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

function writeSummary(shots, skipped, compareRef) {
  const lines = [
    "# Real-page shots",
    "",
    `Output: \`${path.relative(repoRoot, outDir) || outDir}\``,
    "",
  ];
  const rows = [];
  if (compareRef) {
    const PNG = loadPngjs()?.PNG;
    lines.push(`Compared \`${compareRef}\` (before) with the working tree (after).`);
    if (!PNG)
      lines.push(
        "",
        "_pngjs is not installed in this checkout (it is only a transitive dependency): files are paired and compared by hash, with no pixel-diff percentage._",
      );
    lines.push("", "| Route | Width | Scheme | Diff % | Note |", "| --- | --- | --- | --- | --- |");
    const key = (s) => `${s.route}|${s.width}|${s.scheme}`;
    const before = new Map(shots.filter((s) => s.side === "before").map((s) => [key(s), s]));
    for (const a of shots.filter((s) => s.side === "after")) {
      const b = before.get(key(a));
      let pct = "—";
      let note = "";
      if (!a.ok || !b?.ok)
        note = !a.ok ? `after failed: ${a.error}` : `before failed: ${b?.error ?? "missing"}`;
      else if (!PNG) {
        const same = sha(path.join(outDir, b.file)) === sha(path.join(outDir, a.file));
        note = same ? "byte-identical" : "differs (no pngjs for a percentage)";
      } else {
        const d = diffPercent(PNG, path.join(outDir, b.file), path.join(outDir, a.file));
        pct = d.percent.toFixed(2);
        if (d.sizeChanged) note = `page height ${d.a.height}→${d.b.height}`;
        a.diffPercent = Number(pct);
      }
      rows.push({
        route: a.route,
        width: a.width,
        scheme: a.scheme,
        diffPercent: a.diffPercent ?? null,
        note,
      });
      lines.push(`| ${a.route} | ${a.width} | ${a.scheme} | ${pct} | ${note} |`);
    }
  } else {
    lines.push("| Route | Width | Scheme | Result |", "| --- | --- | --- | --- |");
    for (const s of shots)
      lines.push(
        `| ${s.route} | ${s.width} | ${s.scheme} | ${s.ok ? "ok" : `FAILED: ${s.error}`} |`,
      );
  }
  if (skipped.length) {
    lines.push("", "## Skipped", "");
    for (const s of skipped) lines.push(`- \`${s.route}\`: ${s.reason}`);
  }
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, "summary.md"), `${lines.join("\n")}\n`);
  writeFileSync(
    path.join(outDir, "summary.json"),
    `${JSON.stringify({ compare: compareRef ?? null, shots, skipped, diffs: rows }, null, 2)}\n`,
  );
  console.log(`\n${lines.join("\n")}`);
}

// ---------------------------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------------------------

function prepareWorktree(ref) {
  const dir = path.join(os.tmpdir(), `real-page-shots-wt-${process.pid}`);
  worktreePath = dir; // set first so cleanup runs even if the install or build fails
  log(`creating a worktree of ${ref} at ${dir}`);
  execFileSync("git", ["worktree", "add", "--detach", dir, ref], {
    cwd: repoRoot,
    stdio: "inherit",
  });
  const run = (cmd, a) => {
    const r = spawnSync(cmd, a, { cwd: dir, stdio: "inherit" });
    if (r.status !== 0) throw new Error(`${cmd} ${a.join(" ")} failed in the worktree`);
  };
  run("pnpm", ["install", "--frozen-lockfile", "--prefer-offline"]);
  const apps = [...new Set(routes.map((r) => APPS[r.app].pkg))];
  run("pnpm", ["turbo", "run", "build", ...apps.map((p) => `--filter=${p}^...`)]);
  return dir;
}

async function main() {
  mkdirSync(outDir, { recursive: true });
  log(`routes: ${routes.map((r) => r.id).join(", ")}`);
  log(`output: ${outDir}`);
  let shots = [];
  let skipped = [];

  try {
    if (args.compare) {
      // Both passes use the same ports, so the servers must be ours to start and stop.
      for (const name of new Set(routes.map((r) => r.app))) {
        if (await isListening(APPS[name].port)) {
          throw new Error(
            `--compare needs :${APPS[name].port} free (a server is already running); stop it first`,
          );
        }
      }
      const worktree = prepareWorktree(args.compare);
      const before = await pass(worktree, "before");
      const after = await pass(repoRoot, "after");
      shots = [...before.results, ...after.results];
      skipped = [
        ...before.skipped.map((s) => ({ ...s, route: `${s.route} (before)` })),
        ...after.skipped.map((s) => ({ ...s, route: `${s.route} (after)` })),
      ];
    } else {
      const r = await pass(repoRoot, null);
      shots = r.results;
      skipped = r.skipped;
    }
  } finally {
    stopStarted();
    removeWorktree();
  }
  writeSummary(shots, skipped, args.compare);
  const failed = shots.filter((s) => !s.ok).length + skipped.length;
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  stopStarted();
  removeWorktree();
  console.error(`[real-page-shots] ${err.message}`);
  process.exit(1);
});
