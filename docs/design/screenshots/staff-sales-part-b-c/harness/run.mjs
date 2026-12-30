// Draws the Bid admin Sales list with the real SalesStaffList, view model and kit, light and dark,
// at 1440 and 375. Run from the repo root after `pnpm install` and a build of the workspace
// packages, once on main (`before`) and once on the branch (`after`):
//   CHROMIUM_PATH=... node docs/design/screenshots/staff-sales-part-b-c/harness/run.mjs before|after
// `before` takes the tabs main has (All, Upcoming, Live, Closed, Needs setup), so its empty
// tabs are the ones a person sees today; `after` takes the new tabs.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../../..");
const out = resolve(here, "..");
const require = createRequire(join(root, "package.json"));
const esbuild = require("esbuild");
const postcss = require("postcss");
const tailwind = require("@tailwindcss/postcss");
const { chromium } = require("playwright");
const mode = process.argv[2] ?? "after";
const web = join(root, "apps/web");
const work = mkdtempSync(join(tmpdir(), "sales-shots-"));
const stub = (name) => join(here, name);
await esbuild.build({
  entryPoints: [join(here, "entry.tsx")],
  outfile: join(work, "app.js"),
  bundle: true,
  jsx: "automatic",
  tsconfig: join(web, "tsconfig.json"),
  define: { "process.env.NODE_ENV": '"production"' },
  banner: { js: "window.process = window.process || { env: {} };" },
  nodePaths: [join(web, "node_modules"), join(root, "node_modules")],
  loader: { ".woff2": "dataurl", ".png": "dataurl", ".svg": "dataurl" },
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /^server-only$/ }, () => ({
          path: "server-only",
          namespace: "empty",
        }));
        b.onLoad({ filter: /.*/, namespace: "empty" }, () => ({ contents: "" }));
        // Server-only code (server actions, readers) is never drawn: a module that answers anything.
        b.onResolve(
          { filter: /(\.server|\/actions|\/actions\/.*)$|^next\/(headers|cache|server)$/ },
          (a) => ({
            path: a.path,
            namespace: "serverstub",
          }),
        );
        b.onLoad({ filter: /.*/, namespace: "serverstub" }, () => ({
          contents:
            "module.exports = new Proxy({}, { get: (_t, k) => k === '__esModule' ? false : () => undefined });",
          loader: "js",
        }));
        // Node built-ins reached through server-only code the page never runs.
        b.onResolve(
          {
            filter:
              /^(node:)?(fs|stream|zlib|util|crypto|path|os|net|tls|http|https|events|buffer|url|child_process|dns|assert|querystring|string_decoder|perf_hooks|async_hooks|worker_threads|readline|module|v8|vm)$/,
          },
          (a) => ({
            path: a.path,
            namespace: "serverstub",
          }),
        );
        b.onResolve({ filter: /^next\/link$/ }, () => ({ path: stub("stubs-link.tsx") }));
        b.onResolve({ filter: /^next\/navigation$/ }, () => ({
          path: stub("stubs-navigation.ts"),
        }));
        b.onResolve({ filter: /components\/exports\/export-button$/ }, () => ({
          path: stub("stubs-export.tsx"),
        }));
      },
    },
  ],
  logLevel: "warning",
});
const globals = join(web, "src/app/globals.css");
const css = (
  await postcss([tailwind({ base: web })]).process(
    `${readFileSync(globals, "utf8")}\n@source "${here}";\n@source "${join(web, "src/components/admin/sales")}";\n`,
    { from: globals },
  )
).css;
writeFileSync(join(work, "app.css"), css);
const page = (theme) =>
  `<!doctype html><html lang="en" class="${theme === "dark" ? "dark" : ""}" data-theme="${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"></head><body><div id="root"></div><script src="app.js"></script></body></html>`;
writeFileSync(join(work, "light.html"), page("light"));
writeFileSync(join(work, "dark.html"), page("dark"));

// scene name -> [scene, lens]. `before` has no Drafts or Cancelled tab: its drafts view is Needs
// setup and its ended view is Closed, which is what a person has today.
const SCENES =
  mode === "before"
    ? [
        ["list", "list", "all"],
        ["empty-live", "empty", "live"],
        ["empty-upcoming", "empty", "upcoming"],
        ["empty-drafts", "empty", "setup"],
        ["empty-ended", "empty", "closed"],
      ]
    : [
        ["list", "list", "all"],
        ["empty-live", "empty", "live"],
        ["empty-upcoming", "empty", "upcoming"],
        ["empty-drafts", "empty", "drafts"],
        ["empty-ended", "empty", "ended"],
        ["empty-cancelled", "empty", "cancelled"],
      ];
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);
mkdirSync(out, { recursive: true });
for (const theme of ["light", "dark"]) {
  for (const width of [1440, 375]) {
    const ctx = await browser.newContext({
      viewport: { width, height: width === 1440 ? 900 : 812 },
      colorScheme: theme,
      deviceScaleFactor: 1,
    });
    const tab = await ctx.newPage();
    tab.on("pageerror", (e) => console.error("page error:", e.message));
    for (const [name, scene, lens] of SCENES) {
      await tab.goto(
        `${pathToFileURL(join(work, `${theme}.html`)).href}?mode=${mode}&scene=${scene}&lens=${lens}`,
      );
      await tab.evaluate(() => document.fonts.ready);
      await tab.screenshot({
        path: join(out, `${name}-${mode}-${width}-${theme}.png`),
        fullPage: true,
      });
    }
    await ctx.close();
  }
}
await browser.close();
