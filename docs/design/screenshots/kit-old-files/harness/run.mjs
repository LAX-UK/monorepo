// Draws a kit Switch, SegmentedControl, TabNav, Toaster, EmptyState and StatusBadge from the real
// components, at the client density (lax bid) and the staff density (Bid admin), at 1440 and 375,
// light and dark. Only the shell is replaced by a sample page; the CSS is the web app's own. Run
// from the repo root after `pnpm install`, once on origin/main and once on the branch:
//
//   node docs/design/screenshots/kit-old-files/harness/run.mjs <before|after>
//
// It writes `{product}-{piece}-{width}-{theme}-{before|after}.png` next to the README.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PIECES = ["switch", "segmented", "tabs", "toast", "empty", "badge"];
const label = process.argv[2];
if (label !== "before" && label !== "after") throw new Error("pass before or after");
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../../..");
const web = join(root, "apps/web");
const out = resolve(here, "..");
const require = createRequire(join(root, "package.json"));
const esbuild = require("esbuild");
const postcss = require("postcss");
const tailwind = require("@tailwindcss/postcss");
const { chromium } = require("playwright");

const work = mkdtempSync(join(tmpdir(), "kit-old-files-"));
await esbuild.build({
  entryPoints: [join(here, "entry.tsx")],
  outfile: join(work, "bundle.js"),
  bundle: true,
  format: "iife",
  jsx: "automatic",
  tsconfig: join(web, "tsconfig.json"),
  loader: { ".css": "empty" },
  define: { "process.env.NODE_ENV": '"production"' },
  nodePaths: [
    join(web, "node_modules"),
    join(root, "packages/ui/node_modules"),
    join(root, "node_modules"),
  ],
  logLevel: "warning",
});
const globals = join(web, "src/app/globals.css");
const css = (
  await postcss([tailwind({ base: web })]).process(readFileSync(globals, "utf8"), { from: globals })
).css;
const script = readFileSync(join(work, "bundle.js"), "utf8");

mkdirSync(out, { recursive: true });
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);
for (const theme of ["light", "dark"]) {
  writeFileSync(
    join(work, `page-${theme}.html`),
    `<!doctype html><html lang="en" class="${theme === "dark" ? "dark" : ""}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><div id="root"></div><script>${script.replaceAll("</script", "<\\/script")}</script></body></html>`,
  );
}
for (const product of ["bid", "admin"]) {
  for (const theme of ["light", "dark"]) {
    for (const width of [1440, 375]) {
      const ctx = await browser.newContext({
        viewport: { width, height: 360 },
        deviceScaleFactor: 1,
        colorScheme: theme,
        reducedMotion: "reduce",
      });
      const tab = await ctx.newPage();
      const url = `${pathToFileURL(join(work, `page-${theme}.html`)).href}?product=${product}`;
      for (const state of PIECES) {
        await tab.goto(`${url}&piece=${state}`);
        await tab.evaluate(() => document.fonts.ready);
        if (state === "toast") await tab.waitForSelector("[data-sonner-toast]");
        await tab.waitForTimeout(500);
        await tab.screenshot({
          path: join(out, `${product}-${state}-${width}-${theme}-${label}.png`),
        });
      }
      await ctx.close();
    }
  }
}
await browser.close();
