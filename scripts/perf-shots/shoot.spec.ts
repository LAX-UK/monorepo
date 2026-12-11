import fs from "node:fs";
import path from "node:path";
import { type Browser, type BrowserContext, type Page, expect, test } from "@playwright/test";

/**
 * Screenshots one app's pages in the real, seeded stack for one build ("label"), so builds can be
 * compared pixel by pixel. Every shot first proves the page really rendered (status, address,
 * heading, no error screen, scheme), because two identical error pages would also diff to zero.
 */
const APP = process.env.PERF_APP ?? "";
const LABEL = process.env.PERF_LABEL ?? "run";
const ROOT = process.env.PERF_ROOT ?? "/tmp/perf";
const BASE = process.env.PLAYWRIGHT_BASE_URL ?? "";
const OUT = path.join(ROOT, "shots", APP, LABEL);
const URLS_FILE = path.join(ROOT, `urls-${APP}.json`);
const AUTH_FILE = path.join(ROOT, `auth-${APP}.json`);

const VIEWPORTS = [
  { tag: "1440", width: 1440, height: 900 },
  { tag: "375", width: 375, height: 812 },
] as const;
const SCHEMES = ["light", "dark"] as const;
type Scheme = (typeof SCHEMES)[number];

type PageSpec = {
  name: string;
  /** A path, or a function that finds one once from the live site (every build then reuses it). */
  path: string | ((page: Page) => Promise<string>);
};

const firstLink = (listing: string, pattern: RegExp) => async (page: Page) => {
  await page.goto(listing, { waitUntil: "domcontentloaded" });
  const hrefs = await page
    .locator("a[href]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("href") ?? ""));
  const found = hrefs.find((href) => pattern.test(href));
  if (!found) throw new Error(`No link matching ${pattern} on ${listing}`);
  return found;
};

const PAGES: Record<string, PageSpec[]> = {
  shop: [
    { name: "home", path: "/" },
    { name: "catalogue", path: "/artworks" },
    { name: "artwork", path: firstLink("/artworks", /^\/artworks\/[^/?#]+$/) },
  ],
  art: [
    { name: "home", path: "/" },
    { name: "paintings", path: "/paintings" },
    { name: "artist", path: firstLink("/artists", /^\/artists\/[^/?#]+$/) },
    { name: "help", path: "/help" },
  ],
  account: [
    { name: "account", path: "/account" },
    { name: "security", path: "/account/security" },
  ],
  "shop-admin": [
    { name: "login", path: "/login" },
    { name: "overview", path: "/overview" },
  ],
};

/** One menu per app, opened on first open; the first listed name that is visible is used. */
const MENUS: Record<string, { page: string; names: RegExp[] }> = {
  shop: { page: "home", names: [/open menu/i, /family menu/i, /main menu/i] },
  art: { page: "home", names: [/open menu/i, /family menu/i, /main menu/i] },
  account: { page: "account", names: [/open menu/i, /account menu/i, /your account/i] },
  "shop-admin": { page: "overview", names: [/open menu/i, /staff tools menu/i, /account menu/i] },
};

const needsSignIn = APP === "account" || APP === "shop-admin";

/** Pages that must be reached without a session. */
const signedOutPages = new Set(["shop-admin:login"]);

async function signedInState(browser: Browser): Promise<string | undefined> {
  if (!needsSignIn) return undefined;
  if (fs.existsSync(AUTH_FILE)) return AUTH_FILE;
  fs.mkdirSync(ROOT, { recursive: true });
  if (APP === "account") {
    const { collectorCredentials, signInAccount } = await import(
      "../../apps/account/e2e/helpers/account-e2e"
    );
    const credentials = collectorCredentials();
    if (!credentials) throw new Error("ACCOUNT_E2E_COLLECTOR_EMAIL / _PASSWORD not set");
    const context = await browser.newContext({ baseURL: BASE });
    const page = await context.newPage();
    await signInAccount(page, credentials);
    await context.storageState({ path: AUTH_FILE });
    await context.close();
  } else {
    const { administratorAccount, openStaffSession } = await import(
      "../../apps/shop-admin/e2e/support/page-session"
    );
    const account = administratorAccount();
    if (!account) throw new Error("PLAYWRIGHT_STAFF_EMAIL / _PASSWORD not set");
    const session = await openStaffSession({
      browser,
      baseURL: BASE,
      account,
      theme: "light",
      viewport: { width: 1440, height: 900 },
    });
    await session.context.storageState({ path: AUTH_FILE });
    // Left signed in on purpose: every build is shot with this one session.
    await session.context.close();
  }
  return AUTH_FILE;
}

async function newContext(
  browser: Browser,
  scheme: Scheme,
  viewport: { width: number; height: number },
  storageState: string | undefined,
  signedOut: boolean,
): Promise<BrowserContext> {
  const context = await browser.newContext({
    baseURL: BASE,
    colorScheme: scheme,
    reducedMotion: "reduce",
    // The staff app's style policy refuses the one style rule that stops animations.
    bypassCSP: true,
    viewport,
    ...(storageState && !signedOut ? { storageState } : {}),
  });
  await context.addCookies(
    ["lax_theme", "lax_staff_theme"].map((name) => ({ name, value: scheme, url: BASE })),
  );
  await context.addInitScript(
    ([key, value]) => {
      try {
        localStorage.setItem(key as string, value as string);
      } catch {}
    },
    ["lax-account-theme", scheme],
  );
  return context;
}

const ERROR_HEADING =
  /could not load|something went wrong|page not found|not found|access denied|error/i;

async function settle(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
  await page.addStyleTag({
    content:
      "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}",
  });
  await page.evaluate(() => document.fonts.ready);
  // Scroll the whole page once so lazy pictures load, then come back to the top.
  await page.evaluate(async () => {
    const step = Math.max(300, window.innerHeight - 100);
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
    window.scrollTo(0, 0);
  });
  await page
    .waitForFunction(() => [...document.images].every((image) => image.complete), undefined, {
      timeout: 20_000,
    })
    .catch(() => {});
  await page.waitForTimeout(400);
}

function luminance(rgb: string): number | null {
  const match = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!match) return null;
  const [r, g, b] = [match[1], match[2], match[3]].map((value) => Number(value) / 255);
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

type Problem = { shot: string; problem: string };
const problems: Problem[] = [];
const log: Record<string, unknown>[] = [];

async function shoot(page: Page, shot: string, scheme: Scheme, fullPage: boolean): Promise<void> {
  await settle(page);
  const bg = await page.evaluate(() => {
    const body = getComputedStyle(document.body).backgroundColor;
    const html = getComputedStyle(document.documentElement).backgroundColor;
    return body === "rgba(0, 0, 0, 0)" ? html : body;
  });
  const lum = luminance(bg);
  if (lum !== null) {
    if (scheme === "dark" && lum > 0.5) problems.push({ shot, problem: `not dark (bg ${bg})` });
    if (scheme === "light" && lum < 0.5) problems.push({ shot, problem: `not light (bg ${bg})` });
  }
  fs.mkdirSync(OUT, { recursive: true });
  await page.screenshot({
    path: path.join(OUT, `${shot}.png`),
    fullPage,
    animations: "disabled",
    mask: [page.locator("time")],
  });
  log.push({ shot, bg, url: page.url() });
}

async function open(page: Page, target: string, shot: string, signedOut: boolean): Promise<void> {
  const response = await page.goto(target, { waitUntil: "domcontentloaded" });
  const status = response?.status() ?? 0;
  if (status !== 200) problems.push({ shot, problem: `status ${status}` });
  const pathname = new URL(page.url()).pathname;
  const wanted = target.split("?")[0] ?? target;
  if (pathname.replace(/\/$/, "") !== wanted.replace(/\/$/, "")) {
    problems.push({ shot, problem: `ended on ${pathname}` });
  }
  const heading = page.getByRole("heading", { level: 1 }).first();
  await heading.waitFor({ state: "visible", timeout: 30_000 }).catch(() => {
    problems.push({ shot, problem: "no visible h1" });
  });
  const text = ((await heading.textContent().catch(() => "")) ?? "").trim();
  if (ERROR_HEADING.test(text) && !signedOut) {
    problems.push({ shot, problem: `error-like h1 "${text}"` });
  }
}

test(`${APP} ${LABEL}`, async ({ browser }) => {
  const specs = PAGES[APP];
  if (!specs) throw new Error(`Unknown app ${APP}`);
  const storageState = await signedInState(browser);

  // Slugs are found once, by the first build, and every later build opens the same addresses.
  const resolved: Record<string, string> = fs.existsSync(URLS_FILE)
    ? JSON.parse(fs.readFileSync(URLS_FILE, "utf8"))
    : {};
  if (specs.some((spec) => typeof spec.path === "function" && !resolved[spec.name])) {
    const context = await newContext(browser, "light", VIEWPORTS[0], storageState, false);
    const page = await context.newPage();
    for (const spec of specs) {
      if (typeof spec.path === "function" && !resolved[spec.name]) {
        resolved[spec.name] = await spec.path(page);
      }
    }
    await context.close();
    fs.mkdirSync(ROOT, { recursive: true });
    fs.writeFileSync(URLS_FILE, JSON.stringify(resolved, null, 2));
  }

  const failedStatic: string[] = [];
  const pageErrors: string[] = [];

  for (const scheme of SCHEMES) {
    for (const viewport of VIEWPORTS) {
      for (const spec of specs) {
        const signedOut = signedOutPages.has(`${APP}:${spec.name}`);
        const context = await newContext(browser, scheme, viewport, storageState, signedOut);
        const page = await context.newPage();
        const shot = `${spec.name}-${viewport.tag}-${scheme}`;
        page.on("pageerror", (error) => pageErrors.push(`${shot}: ${error.message}`));
        page.on("requestfailed", (request) => {
          if (request.url().includes("/_next/static/")) {
            failedStatic.push(`${shot}: ${request.url()}`);
          }
        });
        page.on("response", (response) => {
          if (response.url().includes("/_next/static/") && response.status() >= 400) {
            failedStatic.push(`${shot}: ${response.status()} ${response.url()}`);
          }
        });
        const target = typeof spec.path === "string" ? spec.path : (resolved[spec.name] ?? "");
        await open(page, target, shot, signedOut);
        await shoot(page, shot, scheme, true);

        const menu = MENUS[APP];
        if (menu && menu.page === spec.name) {
          const menuShot = `${spec.name}-menu-${viewport.tag}-${scheme}`;
          let opened = false;
          for (const name of menu.names) {
            const button = page.getByRole("button", { name }).first();
            if (await button.isVisible().catch(() => false)) {
              await button.click();
              await page.waitForTimeout(600);
              await shoot(page, menuShot, scheme, false);
              opened = true;
              break;
            }
          }
          if (!opened) log.push({ shot: menuShot, note: "no menu button found" });
        }
        await context.close();
      }
    }
  }

  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(
    path.join(OUT, "_report.json"),
    JSON.stringify({ app: APP, label: LABEL, problems, pageErrors, failedStatic, log }, null, 2),
  );
  expect(problems, JSON.stringify(problems, null, 2)).toEqual([]);
});
