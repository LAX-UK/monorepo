// Draws the bid dialog for each state, at 1440 and 375, light and dark, and writes
// `{prefix}-{state}-{width}-{theme}.png` to the folder above. It bundles the real dialog (see
// entry.tsx) with esbuild, compiles `globals.css` with Tailwind 4 and drives it in Chromium.
//
//   node docs/design/screenshots/bid-limits-pr4/harness/run.mjs [--web <apps/web>] [--domain <packages/domain/src>] [--prefix after] [state ...]
//
// For "before" shots, check out the base commit in a worktree and point --web and --domain at it;
// the kit and the other packages stay as they are here (this change does not touch them).
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../../..");
const out = resolve(here, "..");
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args.splice(at, 2)[1] : fallback;
};
const web = resolve(flag("web", join(root, "apps/web")));
const domainSrc = flag("domain", null);
const prefix = flag("prefix", "after");
const states = args.length
  ? args
  : [
      "loading",
      "error",
      "refused-above-ceiling",
      "refused-lot-at-ceiling",
      "confirm-needed",
      "confirm-expired",
      "success",
    ];

const require = createRequire(join(root, "package.json"));
const esbuild = require("esbuild");
const postcss = require("postcss");
const tailwind = require("@tailwindcss/postcss");
const { chromium } = require("playwright");

const alias = { "@": join(web, "src"), "next/link": join(here, "stubs/next-link.tsx") };
const aliasPlugin = {
  name: "alias",
  setup(build) {
    build.onResolve({ filter: /^next\/link$/ }, () => ({ path: alias["next/link"] }));
    build.onResolve({ filter: /^@\// }, (args) =>
      build.resolve(`./${args.path.slice(2)}`, { resolveDir: alias["@"], kind: args.kind }),
    );
    if (domainSrc) {
      build.onResolve({ filter: /^@auction\/domain$/ }, () => ({
        path: join(resolve(domainSrc), "index.ts"),
      }));
    }
  },
};

const work = mkdtempSync(join(tmpdir(), "bid-limits-harness-"));
await esbuild.build({
  entryPoints: [join(here, "entry.tsx")],
  outfile: join(work, "bundle.js"),
  bundle: true,
  platform: "browser",
  format: "iife",
  jsx: "automatic",
  tsconfig: join(web, "tsconfig.json"),
  loader: { ".css": "empty" },
  define: { "process.env.NODE_ENV": '"production"' },
  nodePaths: [
    join(root, "apps/web/node_modules"),
    join(root, "packages/domain/node_modules"),
    join(root, "node_modules"),
  ],
  plugins: [aliasPlugin],
  logLevel: "warning",
});

const globals = join(root, "apps/web/src/app/globals.css");
const css = (
  await postcss([tailwind({ base: join(root, "apps/web") })]).process(
    readFileSync(globals, "utf8"),
    {
      from: globals,
    },
  )
).css;

// What the bidder presses to reach each state. A step that is not on screen is skipped, so the
// same script runs against the dialog before and after this change.
const press = async (page, name, { optional = false } = {}) => {
  const button = page.getByRole("button", { name }).first();
  if (optional && !(await button.isEnabled({ timeout: 500 }).catch(() => false))) return;
  await button.click();
};
const typeLarge = async (page, amount = "125100") => {
  await page.getByRole("radio", { name: /set a maximum bid/i }).click();
  await page.getByRole("button", { name: "Type an amount" }).click();
  await page.getByLabel("Your maximum").fill(amount);
  await page.waitForTimeout(150);
};
const steps = {
  loading: async (page) => {
    await press(page, /^Confirm bid of/);
    await page.waitForTimeout(200);
  },
  error: async (page) => {
    await press(page, /^Confirm bid of/);
    await page.getByRole("alert").waitFor();
  },
  // The refused amount stays in the field. The dialog asks for the second yes before it knows the
  // ceiling (an amount this large is also far above the estimate), so the bidder says yes, then
  // the server refuses.
  "refused-above-ceiling": async (page) => {
    await typeLarge(page, "150000000");
    await press(page, /^Confirm maximum of/, { optional: true });
    await press(page, /^Yes, (set|use)/, { optional: true });
    await page.getByRole("alert").waitFor();
  },
  "refused-lot-at-ceiling": async (page) => {
    await press(page, /^Confirm bid of/);
    await press(page, /^Yes, bid/, { optional: true });
    await page.getByRole("alert").waitFor();
  },
  "confirm-needed": async (page) => {
    await typeLarge(page);
    await press(page, /^Confirm maximum of/, { optional: true });
    await page.waitForTimeout(150);
  },
  "confirm-expired": async (page) => {
    await typeLarge(page);
    // After: confirm, then "Yes, ..." on the check. Before: "Yes, use ..." on the inline notice, then confirm.
    await press(page, /^Confirm maximum of/, { optional: true });
    await press(page, /^Yes, (set|use)/);
    await press(page, /^Confirm maximum of/, { optional: true });
    await page.waitForTimeout(300);
  },
  success: async (page) => {
    await press(page, /^Confirm bid of/);
    await page.locator("[data-bid-placed]").waitFor();
  },
};

const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);
mkdirSync(out, { recursive: true });
for (const state of states) {
  for (const theme of ["light", "dark"]) {
    const html = `<!doctype html><html lang="en" class="${theme === "dark" ? "dark" : ""}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><div id="root"></div><script src="bundle.js"></script></body></html>`;
    writeFileSync(join(work, "page.html"), html);
    for (const width of [1440, 375]) {
      const ctx = await browser.newContext({
        viewport: { width, height: width === 375 ? 780 : 900 },
        deviceScaleFactor: 1,
        colorScheme: theme,
        reducedMotion: "reduce",
      });
      const page = await ctx.newPage();
      await page.goto(pathToFileURL(join(work, "page.html")).href);
      await page.evaluate((s) => window.mountBidDialog(s), state);
      await page.getByRole("dialog").waitFor();
      await page.waitForTimeout(200);
      await steps[state](page);
      // The dialog body scrolls on a phone: bring the new state into view, as focus does for a person.
      const arrived = page.locator('fieldset, [role="alert"]').first();
      if ((await arrived.count()) > 0) await arrived.scrollIntoViewIfNeeded();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      if (overflow > 0)
        console.warn(`  ${state} ${width} ${theme}: scrolls sideways by ${overflow}px`);
      await page.screenshot({ path: join(out, `${prefix}-${state}-${width}-${theme}.png`) });
      await ctx.close();
    }
  }
  console.log(prefix, state);
}
await browser.close();
