// Draws the real lax art search, Help search, sort and price components, and the real lax shop
// BasketAddedPanel (open, sample props), light and dark at 1440 and 375, with next/* stubbed.
// From the repo root, after `pnpm install` and a build of the workspace packages:
//   SRC=<repo root holding the code to draw> node <this file> before|after
// `after` draws this checkout; for `before` point SRC at a worktree of origin/main.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../../..");
const src = resolve(process.env.SRC ?? root);
const out = resolve(here, "..");
const require = createRequire(join(root, "package.json"));
const esbuild = require("esbuild");
const postcss = require("postcss");
const tailwind = require("@tailwindcss/postcss");
const { chromium } = require("playwright");
const mode = process.argv[2] ?? "after";
const map = {
  "next/link": join(here, "stubs/next-link.tsx"),
  "next/image": join(here, "stubs/next-image.tsx"),
  "next/navigation": join(here, "stubs/next-navigation.ts"),
};
const work = mkdtempSync(join(tmpdir(), "kit-plan-2-"));

async function bundle(app) {
  const outfile = join(work, `${app}.js`);
  await esbuild.build({
    entryPoints: [join(here, `entry-${app}.tsx`)],
    outfile,
    bundle: true,
    platform: "browser",
    format: "iife",
    jsx: "automatic",
    tsconfig: join(src, "apps", app, "tsconfig.json"),
    loader: { ".css": "empty", ".webp": "dataurl", ".png": "dataurl", ".svg": "dataurl" },
    define: { "process.env.NODE_ENV": '"production"' },
    nodePaths: [join(root, "apps", app, "node_modules"), join(root, "node_modules")],
    plugins: [
      {
        name: "stubs",
        setup(b) {
          b.onResolve({ filter: /^server-only$/ }, () => ({ path: "server-only", namespace: "e" }));
          b.onLoad({ filter: /.*/, namespace: "e" }, () => ({ contents: "" }));
          b.onResolve({ filter: /^next\/(link|image|navigation)$/ }, (a) => ({
            path: map[a.path],
          }));
        },
      },
    ],
    logLevel: "warning",
  });
  return readFileSync(outfile, "utf8");
}

async function styles(app) {
  const dir = join(src, "apps", app, "src/app");
  const layout = readFileSync(join(dir, "layout.tsx"), "utf8");
  const files = [...layout.matchAll(/import "\.\/([\w-]+\.css)"/g)].map((m) => join(dir, m[1]));
  let css = "";
  for (const file of files) {
    css += (
      await postcss([tailwind({ base: join(src, "apps", app) })]).process(
        readFileSync(file, "utf8"),
        {
          from: file,
        },
      )
    ).css;
  }
  return css;
}

const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);
mkdirSync(out, { recursive: true });
for (const app of ["art", "shop"]) {
  const js = await bundle(app);
  const css = await styles(app);
  for (const theme of ["light", "dark"]) {
    writeFileSync(
      join(work, `${app}.html`),
      `<!doctype html><html lang="en" class="${theme === "dark" ? "dark" : ""}" data-theme="${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><div id="root"></div><script>${js.replaceAll("</script>", "<\\/script>")}</script></body></html>`,
    );
    for (const width of [1440, 375]) {
      const ctx = await browser.newContext({
        viewport: { width, height: 800 },
        colorScheme: theme,
      });
      const tab = await ctx.newPage();
      tab.on("pageerror", (e) => console.log(app, "pageerror", e.message));
      await tab.goto(pathToFileURL(join(work, `${app}.html`)).href);
      await tab.waitForTimeout(800);
      await tab.screenshot({
        path: join(out, `${app}-${mode}-${width}-${theme}.png`),
        fullPage: app === "art",
      });
      await ctx.close();
    }
  }
}
await browser.close();
