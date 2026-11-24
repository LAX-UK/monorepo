// Draws the home page for each scenario and width, light and dark, with the real section builders
// and components over made-up fixtures (see scenarios.ts). Only the network, the router and
// next/image are stubbed (see stubs/). Run from the repo root after `pnpm install` and a build of
// the workspace packages:
//
//   node docs/design/screenshots/bid-home-notable-results/harness/run.mjs [scenario ...]
//
// It writes `{scenario}-{width}-{theme}.png` next to the README.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../../..");
const web = join(root, "apps/web");
const out = resolve(here, "..");
const require = createRequire(join(root, "package.json"));
const esbuild = require("esbuild");
const postcss = require("postcss");
const tailwind = require("@tailwindcss/postcss");
const { chromium } = require("playwright");

const stub = (file) => join(here, "stubs", file);
const stubs = new Map([
  ["next/link", stub("next-link.tsx")],
  ["next/image", stub("next-image.tsx")],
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
    build.onResolve({ filter: /^next\/(link|image|navigation)$/ }, (args) => ({
      path: stubs.get(args.path),
    }));
    for (const filter of boundaryModules) build.onResolve({ filter }, () => ({ path: boundaries }));
  },
};

const work = mkdtempSync(join(tmpdir(), "bid-home-harness-"));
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
  plugins: [harnessPlugin],
  logLevel: "warning",
});
const { renderHome } = require(bundle);

const globals = join(web, "src/app/globals.css");
const css = (
  await postcss([tailwind({ base: web })]).process(readFileSync(globals, "utf8"), { from: globals })
).css;

const widths = [1440, 768, 375, 320];
const wanted = process.argv.slice(2);
const scenarios = wanted.length ? wanted : ["between", "between-few", "between-none", "upcoming"];
// CHROMIUM_PATH points at an installed Chromium when Playwright's own download is not there.
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);
mkdirSync(out, { recursive: true });
for (const scenario of scenarios) {
  const { html, sections } = await renderHome(scenario);
  console.log(scenario, sections.join(" · "));
  for (const theme of ["light", "dark"]) {
    const page = `<!doctype html><html lang="en" class="${theme === "dark" ? "dark" : ""}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body>${html}</body></html>`;
    writeFileSync(join(work, "page.html"), page);
    for (const width of widths) {
      const ctx = await browser.newContext({
        viewport: { width, height: 900 },
        deviceScaleFactor: 1,
        colorScheme: theme,
      });
      const tab = await ctx.newPage();
      await tab.goto(pathToFileURL(join(work, "page.html")).href);
      await tab.waitForLoadState("load");
      const overflow = await tab.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      if (overflow > 0)
        console.warn(`  ${scenario} ${width} ${theme}: scrolls sideways by ${overflow}px`);
      await tab.screenshot({
        path: join(out, `${scenario}-${width}-${theme}.png`),
        fullPage: true,
      });
      await ctx.close();
    }
  }
}
await browser.close();

// ---- keyboard and screen reader walk (WALK=1): Tab through Notable results, then read the section's
// accessibility tree. Written to walk.txt.
if (process.env.WALK) {
  const { html } = await renderHome("between");
  const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body>${html}</body></html>`;
  writeFileSync(join(work, "walk.html"), page);
  const walker = await (
    await chromium.launch(
      process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
    )
  ).newPage({ viewport: { width: 1440, height: 900 } });
  await walker.goto(pathToFileURL(join(work, "walk.html")).href);
  const lines = [
    "Keyboard walk, between seasons, 1440px: Tab from the top of the page; each stop that falls in a home section is listed.",
    "",
  ];
  let last = "";
  for (let i = 0; i < 80; i++) {
    await walker.keyboard.press("Tab");
    const stop = await walker.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const section =
        el.closest("[data-home-section]")?.getAttribute("data-home-section") ?? "(cover/hang)";
      const name = (
        el.getAttribute("aria-label") ||
        el.textContent ||
        el.getAttribute("href") ||
        ""
      )
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 70);
      const ring =
        getComputedStyle(el).outlineStyle !== "none" || getComputedStyle(el).boxShadow !== "none";
      return `${section} | ${el.tagName.toLowerCase()} | ${name} | visible focus style: ${ring}`;
    });
    if (stop && stop !== last) lines.push(stop);
    last = stop ?? last;
    if (stop?.startsWith("recentResults")) break;
  }
  lines.push("", "Accessibility tree of the Notable results section:", "");
  lines.push(await walker.locator('[data-home-section="notableResults"]').ariaSnapshot());
  writeFileSync(join(out, "walk.txt"), `${lines.join("\n")}\n`);
  await walker.context().browser()?.close();
}
