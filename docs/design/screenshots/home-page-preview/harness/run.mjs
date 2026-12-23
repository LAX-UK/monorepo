// Draws the Bid admin "What the home page shows now" section for each state, with the real
// buildHomeComposition, explainHomePage and component over made-up fixtures (see scenarios.ts).
// Only the network, the router and next/link are stubbed (see stubs/). CSS is the web app's
// globals.css compiled with Tailwind 4 (staff theme included); Chromium via Playwright.
//
//   node docs/design/screenshots/home-page-preview/harness/run.mjs [state ...]
//
// It writes `{state}-{width}-{theme}.png` next to the README: 1440 light, 1440 dark, 375 light, 375 dark.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../../..");
const web = join(root, "apps/web");
const out = process.env.SHOTS_OUT ?? resolve(here, "..");
const require = createRequire(join(root, "package.json"));
const esbuild = require("esbuild");
const postcss = require("postcss");
const tailwind = require("@tailwindcss/postcss");
const { chromium } = require("playwright");

const stub = (file) => join(here, "stubs", file);
const stubs = new Map([
  ["next/link", stub("next-link.tsx")],
  ["next/navigation", stub("next-navigation.ts")],
]);
const boundaries = stub("server-boundaries.ts");
const boundaryModules = [
  /^@\/components\/sections\/home\/home-fetchers$/,
  /^@\/components\/sections\/home\/get-home-extras$/,
  /^@\/lib\/data\/artist-names\.server$/,
  /^@\/lib\/data\/http\/session\.server$/,
  /^@\/lib\/data\/http\/watchlist\.server$/,
];

const harnessPlugin = {
  name: "harness",
  setup(build) {
    build.onResolve({ filter: /^server-only$/ }, () => ({
      path: "server-only",
      namespace: "empty",
    }));
    build.onLoad({ filter: /.*/, namespace: "empty" }, () => ({ contents: "" }));
    build.onResolve({ filter: /^next\/(link|navigation)$/ }, (args) => ({
      path: stubs.get(args.path),
    }));
    for (const filter of boundaryModules) build.onResolve({ filter }, () => ({ path: boundaries }));
  },
};

const work = mkdtempSync(join(tmpdir(), "home-preview-harness-"));
const bundle = join(work, "bundle.cjs");
await esbuild.build({
  entryPoints: [join(here, "entry.tsx")],
  outfile: bundle,
  bundle: true,
  platform: "node",
  format: "cjs",
  jsx: "automatic",
  tsconfig: join(web, "tsconfig.json"),
  loader: { ".css": "empty" },
  define: { "process.env.NODE_ENV": '"production"' },
  nodePaths: [join(web, "node_modules"), join(root, "node_modules")],
  external: ["sharp"],
  plugins: [harnessPlugin],
  logLevel: "warning",
});
const { renderState } = require(bundle);

const globals = join(web, "src/app/globals.css");
const css = (
  await postcss([tailwind({ base: web })]).process(readFileSync(globals, "utf8"), { from: globals })
).css;

const shots = [
  [1440, "light"],
  [1440, "dark"],
  [375, "light"],
  [375, "dark"],
];
const wanted = process.argv.slice(2);
const states = wanted.length
  ? wanted
  : ["live", "upcoming", "between", "unread", "error", "loading"];
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);
mkdirSync(out, { recursive: true });
for (const state of states) {
  const html = await renderState(state);
  writeFileSync(join(work, `${state}.html`), html);
  for (const [width, theme] of shots) {
    const page = `<!doctype html><html lang="en" class="${theme === "dark" ? "dark" : ""}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body>${html}</body></html>`;
    writeFileSync(join(work, "page.html"), page);
    const ctx = await browser.newContext({
      viewport: { width, height: 900 },
      deviceScaleFactor: 1,
      colorScheme: theme,
    });
    const tab = await ctx.newPage();
    await tab.goto(pathToFileURL(join(work, "page.html")).href);
    await tab.waitForLoadState("load");
    // Skeletons fade in after a short delay; wait so they are drawn.
    await tab.waitForTimeout(state === "loading" ? 1500 : 100);
    const overflow = await tab.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    if (overflow > 0)
      console.warn(`  ${state} ${width} ${theme}: scrolls sideways by ${overflow}px`);
    await tab.screenshot({ path: join(out, `${state}-${width}-${theme}.png`), fullPage: true });
    await ctx.close();
  }
  console.log("done", state);
}
await browser.close();
