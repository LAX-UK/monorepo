// Draws each scene of entry.tsx at 1440 and 375, light and dark, and writes
// `{scene}-{width}-{theme}.png` to the folder above. It bundles the real components with esbuild,
// compiles `globals.css` with Tailwind 4 and drives them in Chromium. Layout is measured too: at 375
// it fails when the account button touches the page title or the tab bar, or the page scrolls
// sideways.
//
//   node docs/design/screenshots/polish-pack-workspace/harness/run.mjs [--web <apps/web>] [--prefix name] [scene ...]
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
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
const app = flag("app", "web");
const web = resolve(flag("web", join(root, `apps/${app}`)));
const prefix = flag("prefix", "");
const defaults = {
  web: ["watching-ended", "watching-cleared", "team-members-empty"],
  account: ["account-security"],
};
const scenes = args.length ? args : defaults[app];

const require = createRequire(join(root, "package.json"));
const esbuild = require("esbuild");
const postcss = require("postcss");
const tailwind = require("@tailwindcss/postcss");
const { chromium } = require("playwright");

const stub = (name) => join(here, "stubs", name);
const stubs = new Map([
  ["next/link", stub("next-link.tsx")],
  ["next/navigation", stub("next-navigation.tsx")],
  ["next/image", stub("next-image.tsx")],
]);
const aliasPlugin = {
  name: "alias",
  setup(build) {
    build.onResolve({ filter: /^next\/(link|navigation|image)$/ }, (a) => ({
      path: stubs.get(a.path),
    }));
    build.onResolve({ filter: /^@\/lib\/watching\/clear-ended\.actions$/ }, () => ({
      path: stub("clear-ended-actions.ts"),
    }));
    build.onResolve(
      { filter: /^@\/components\/organisation-team\/invite-members-dialog$/ },
      () => ({
        path: stub("invite-members-dialog.tsx"),
      }),
    );
    build.onResolve(
      { filter: /(^|\/)server-only$|\.server$|\.server\.ts$|-actions\.server$/ },
      (a) =>
        a.path === "server-only" || a.path.includes(".server")
          ? { path: stub("server-only.cjs") }
          : undefined,
    );
    build.onResolve(
      {
        filter:
          /^(node:)?(fs|stream|zlib|crypto|buffer|util|path|os|net|tls|events|http|https|url|child_process|dns|assert|string_decoder|querystring|readline|tty|worker_threads|perf_hooks|async_hooks|module|vm)$|^next\/(headers|cache|server|dist\/.*)$|^ioredis$/,
      },
      () => ({ path: stub("server-only.cjs") }),
    );
    build.onResolve({ filter: /^@\// }, (a) =>
      build.resolve(`./${a.path.slice(2)}`, { resolveDir: join(web, "src"), kind: a.kind }),
    );
  },
};

const work = mkdtempSync(join(tmpdir(), "polish-pack-workspace-"));
await esbuild.build({
  entryPoints: [join(here, app === "web" ? "entry.tsx" : `entry-${app}.tsx`)],
  outfile: join(work, "bundle.js"),
  bundle: true,
  platform: "browser",
  format: "iife",
  jsx: "automatic",
  tsconfig: join(web, "tsconfig.json"),
  loader: {
    ".css": "empty",
    ".svg": "dataurl",
    ".png": "dataurl",
    ".webp": "dataurl",
    ".jpg": "dataurl",
  },
  define: { "process.env.NODE_ENV": '"production"' },
  banner: { js: 'var process = { env: { NODE_ENV: "production" } };' },
  nodePaths: [join(web, "node_modules"), join(root, "node_modules")],
  plugins: [aliasPlugin],
  logLevel: "warning",
});

const globals = join(web, "src/app/globals.css");
const css = (
  await postcss([tailwind({ base: web })]).process(readFileSync(globals, "utf8"), { from: globals })
).css;

const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);
mkdirSync(out, { recursive: true });
let failed = false;
for (const theme of ["light", "dark"]) {
  const html = `<!doctype html><html lang="en" class="${theme === "dark" ? "dark" : ""}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><div id="root"></div><script src="bundle.js"></script></body></html>`;
  writeFileSync(join(work, "page.html"), html);
  for (const scene of scenes) {
    for (const width of [1440, 375]) {
      const ctx = await browser.newContext({
        viewport: { width, height: width === 375 ? 812 : 900 },
        deviceScaleFactor: 1,
        colorScheme: theme,
        reducedMotion: "reduce",
      });
      const page = await ctx.newPage();
      page.on("pageerror", (e) => console.warn(`  ${scene} ${width} ${theme}: ${e.message}`));
      // Root-relative images (the logo) come from the app's public folder.
      await page.route(/^file:\/\/\/(?!tmp\/)/, (route) => {
        const file = join(
          web,
          "public",
          decodeURIComponent(new URL(route.request().url()).pathname),
        );
        return existsSync(file) ? route.fulfill({ path: file }) : route.abort();
      });
      await page.goto(pathToFileURL(join(work, "page.html")).href);
      await page.evaluate((id) => window.mount(id), scene);
      await page.getByRole("main").waitFor();
      await page.waitForTimeout(300);
      const measure = () =>
        page.evaluate(() => {
          const rect = (el) => {
            const r = el?.getBoundingClientRect();
            return r ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null;
          };
          const hit = (a, b) => a && b && a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
          const account =
            document.querySelector('[data-testid="phone-account-button"]') ??
            document.querySelector('header [aria-label^="Account menu"]');
          const title = document.querySelector("main h1");
          const barTitle = document.querySelector("header p[aria-hidden]");
          const tabs = document.querySelector(
            '[data-testid="account-bottom-tab-bar"], nav[aria-label="Bid, tabs"]',
          );
          const a = rect(account);
          return {
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            accountOnTitle: hit(a, rect(title)) || hit(a, rect(barTitle)),
            accountOnTabs: hit(a, rect(tabs)),
            account: a,
          };
        });
      const report = await measure();
      if (report.overflow > 0) {
        console.warn(`  ${scene} ${width} ${theme}: scrolls sideways by ${report.overflow}px`);
        failed = true;
      }
      if (width === 375 && (report.accountOnTitle || report.accountOnTabs)) {
        console.warn(`  ${scene} ${width} ${theme}: the account button overlaps`, report);
        failed = true;
      }
      await page.screenshot({ path: join(out, `${prefix}${scene}-${width}-${theme}.png`) });
      if (width === 375) {
        // Scrolled, the page's title moves into the bar beside the account button.
        await page.evaluate(() => {
          const main = document.querySelector("main");
          if (main) main.scrollTop = 600;
        });
        await page.waitForTimeout(300);
        const scrolled = await measure();
        if (scrolled.accountOnTitle || scrolled.accountOnTabs) {
          console.warn(
            `  ${scene} ${width} ${theme}: scrolled, the account button overlaps`,
            scrolled,
          );
          failed = true;
        }
        if (scene.endsWith("phone-header"))
          await page.screenshot({
            path: join(out, `${prefix}${scene}-scrolled-${width}-${theme}.png`),
          });
      }
      await ctx.close();
    }
  }
  console.log(theme, "done");
}
await browser.close();
process.exit(failed ? 1 : 0);
