// Draws the clerk console's "Lot on block" panel for each state, at 1440 and 375, light and dark,
// and writes `{prefix}-{state}-{width}-{theme}.png` to the folder above. It bundles the real panel
// (see entry.tsx) with esbuild, compiles `globals.css` with Tailwind 4 and drives it in Chromium.
//
//   node docs/design/screenshots/bid-limits-pr5/harness/run.mjs [--web <apps/web>] [--prefix after] [state ...]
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
const prefix = flag("prefix", "after");
const states = args.length
  ? args
  : [
      "normal",
      "confirm-needed",
      "confirmed-sent",
      "timed-out",
      "telephone-confirm",
      "above-ceiling",
      "lot-at-ceiling",
    ];

const require = createRequire(join(root, "package.json"));
const esbuild = require("esbuild");
const postcss = require("postcss");
const tailwind = require("@tailwindcss/postcss");
const { chromium } = require("playwright");

const alias = {
  "@": join(web, "src"),
  "next/link": join(here, "../../bid-limits-pr4/harness/stubs/next-link.tsx"),
};
const aliasPlugin = {
  name: "alias",
  setup(build) {
    build.onResolve({ filter: /^next\/link$/ }, () => ({ path: alias["next/link"] }));
    build.onResolve({ filter: /^@\// }, (args) =>
      build.resolve(`./${args.path.slice(2)}`, { resolveDir: alias["@"], kind: args.kind }),
    );
  },
};

const work = mkdtempSync(join(tmpdir(), "bid-limits-pr5-harness-"));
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
  // The app reads other env keys at module scope; in the browser they are all unset.
  banner: { js: "var process = { env: {} };" },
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

// What the clerk does to reach each state: the paddle and amount typed, Enter, and the answers.
const fill = async (page, amount) => {
  await page.getByLabel("Paddle number").fill("142");
  await page.locator("#paddle-bid-amount-sale-1").fill(amount);
};
const steps = {
  normal: async (page) => fill(page, "4600"),
  "confirm-needed": async (page) => {
    await fill(page, "56000");
    await page.keyboard.press("Enter");
    await page.getByRole("status", { name: /more than ten times/ }).waitFor();
  },
  "confirmed-sent": async (page) => {
    await fill(page, "56000");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Yes, enter £56,000" }).click();
    await page.getByRole("button", { name: "Place paddle bid" }).waitFor();
    // The live feed brings the placed bid in as the new price and leader.
    await page.evaluate(() => window.landBid("56000.00", "Paddle 142"));
    await page.getByText("Leading:").waitFor();
  },
  "timed-out": async (page) => {
    await fill(page, "56000");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Yes, enter £56,000" }).click();
    // The token timed out: the check is asked again, with its line.
    await page.getByText("This check timed out.").waitFor();
  },
  "telephone-confirm": async (page) => {
    await page.getByRole("combobox", { name: "Telephone line" }).click();
    await page.getByRole("option", { name: "Tel buyer" }).click();
    await page.locator("#telephone-bid-amount-sale-1").fill("56000");
    await page.getByRole("button", { name: "Place telephone bid" }).click();
    await page.getByRole("status", { name: /more than ten times/ }).waitFor();
  },
  "above-ceiling": async (page) => {
    await fill(page, "150000000");
    await page.keyboard.press("Enter");
    // The console does not know the ceiling, so it asks first; then the server refuses.
    await page.getByRole("button", { name: "Yes, enter £150,000,000" }).click();
    await page.getByRole("alert").waitFor();
  },
  "lot-at-ceiling": async (page) => {
    await fill(page, "4600");
    await page.keyboard.press("Enter");
    await page.getByRole("alert").waitFor();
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
      page.on("pageerror", (e) => console.warn("  page error:", e.message));
      await page.goto(pathToFileURL(join(work, "page.html")).href);
      await page.evaluate((s) => window.mountClerkPanel(s), state);
      await page.getByRole("heading", { name: "Lot on block" }).waitFor();
      await page.waitForTimeout(200);
      await steps[state](page);
      // On a phone the panel is taller than the screen: bring the new state into view.
      const arrived = page.locator('[role="alert"], [role="status"][data-tone="warning"]').first();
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
