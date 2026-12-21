#!/usr/bin/env node
/**
 * Screenshots of the Home kit sheets (`/admin/kit/home`): one PNG per `data-kit-state` section, for
 * both widths and both themes. Run against a local stack (api, auth app and `next dev`), signed in
 * through the auth app's own login form as the seeded local admin:
 *
 *   node scripts/dev/home-kit-shots.mjs --sheet work --out /tmp/shots
 *   node scripts/dev/home-kit-shots.mjs --sheet charts --widths 1440 --themes light
 *
 * Files are named `<role>-<state>-<theme>-<width>.png` (the section id `finance/ready` becomes
 * `finance-ready`). Options (each also an environment variable):
 *   --sheet     work | charts              (default work)
 *   --out       output folder              (default ./home-kit-shots)
 *   --base      the Bid app's address      (KIT_BASE_URL, default http://localhost:3000)
 *   --widths    comma separated            (default 1440,375)
 *   --themes    comma separated            (default light,dark)
 *   --only      keep sections whose id contains this text
 *   --email / --password                   (KIT_EMAIL / KIT_PASSWORD, the seeded local admin)
 *   --chromium  browser binary             (CHROMIUM_PATH, default /opt/pw-browsers/chromium)
 *
 * Playwright is the repository's own (`apps/web`); no browser is downloaded.
 */
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, "../../apps/web/package.json"));
const { chromium } = require("playwright");

function option(name, fallback, env) {
  const index = process.argv.indexOf(`--${name}`);
  if (index !== -1 && process.argv[index + 1]) return process.argv[index + 1];
  return (env && process.env[env]) || fallback;
}

const sheet = option("sheet", "work");
if (!["work", "charts"].includes(sheet)) throw new Error("--sheet must be work or charts");
const out = resolve(option("out", "home-kit-shots"));
const base = option("base", "http://localhost:3000", "KIT_BASE_URL").replace(/\/$/, "");
const widths = option("widths", "1440,375").split(",").map(Number);
const themes = option("themes", "light,dark").split(",");
const only = option("only", "");
const email = option("email", "admin@lax.bid", "KIT_EMAIL");
const password = option("password", "Password123!", "KIT_PASSWORD");
const executablePath = option("chromium", "/opt/pw-browsers/chromium", "CHROMIUM_PATH");
const page_path = "/admin/kit/home";

mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath, args: ["--no-sandbox"] });

/** Signs in through the auth app's login form, once; every context then reuses the session. */
async function signIn() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${base}${page_path}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  if (!page.url().startsWith(base)) {
    // The auth app asks for the email, then the password.
    await page.locator("#email").fill(email);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.locator("#password").waitFor({ state: "visible", timeout: 30_000 });
    await page.locator("#password").fill(password);
    await Promise.all([
      page.waitForURL((url) => url.href.startsWith(base), { timeout: 180_000 }),
      page.getByRole("button", { name: "Sign in" }).click(),
    ]);
  }
  // The session is complete once the page itself has loaded behind it, not at the redirect.
  await page.waitForSelector("[data-kit-sheet=work] [data-kit-state]", {
    state: "attached",
    timeout: 240_000,
  });
  const state = await context.storageState();
  await context.close();
  return state;
}

const storageState = await signIn();
const host = new URL(base).hostname;
let count = 0;

for (const theme of themes) {
  for (const width of widths) {
    const context = await browser.newContext({
      storageState,
      viewport: { width, height: 900 },
      deviceScaleFactor: 2,
      colorScheme: theme === "dark" ? "dark" : "light",
      reducedMotion: "reduce",
    });
    await context.addCookies(
      ["lax_theme", "lax_staff_theme"].map((name) => ({
        name,
        value: theme,
        domain: host,
        path: "/",
      })),
    );
    const page = await context.newPage();
    await page.goto(`${base}${page_path}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
    await page.waitForSelector(`[data-kit-sheet="${sheet}"] [data-kit-state]`, {
      timeout: 180_000,
    });
    // Fonts and the sheet's images settle before anything is captured.
    await page.evaluate(() => document.fonts.ready);
    // The sheet holds a thousand looping skeletons and dots: still them, so a capture is quick.
    await page.addStyleTag({
      content: "*,*::before,*::after{animation:none!important;transition:none!important}",
    });
    // The app shell's sticky header and any fixed layer would sit over the sections: hide them.
    await page.evaluate((sheetName) => {
      for (const portal of document.querySelectorAll("nextjs-portal")) {
        portal.style.setProperty("display", "none", "important");
      }
      const sheetEl = document.querySelector(`[data-kit-sheet="${sheetName}"]`);
      for (const el of document.querySelectorAll("body *")) {
        const position = getComputedStyle(el).position;
        if ((position === "fixed" || position === "sticky") && !sheetEl?.contains(el)) {
          el.style.setProperty("display", "none", "important");
        }
      }
    }, sheet);
    const ids = await page
      .locator(`[data-kit-sheet="${sheet}"] [data-kit-state]`)
      .evaluateAll((elements) => elements.map((el) => el.getAttribute("data-kit-state")));
    for (const id of ids) {
      if (!id || (only && !id.includes(only))) continue;
      const element = page.locator(`[data-kit-sheet="${sheet}"] [data-kit-state="${id}"]`);
      await element.evaluate((el) => el.scrollIntoView({ block: "start" }));
      const file = `${id.replaceAll("/", "-")}-${theme}-${width}.png`;
      await element.screenshot({ path: join(out, file), timeout: 120_000 });
      count += 1;
    }
    await context.close();
  }
}

await browser.close();
console.log(`${count} screenshots in ${out}`);
