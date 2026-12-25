// Draws a Bid InfoPage and a lax.art artworks landing with the cover picture failed, light and
// dark, at 1440 and 375. Run from the repo root after `pnpm install` and a build of the workspace
// packages, once on main (`before`) and once on the branch (`after`):
//   CHROMIUM_PATH=... node docs/design/screenshots/after-picture-title-fallback/harness/run.mjs before|after
// The picture is drawn live, then turned into what TitlePicture renders when it fails (a hidden
// [data-title-picture-failed] marker in place of the picture), because a static render cannot fail.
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
const map = {
  "next/link": join(here, "stubs/next-link.tsx"),
  "next/image": join(here, "stubs/next-image.tsx"),
  "next/navigation": join(here, "stubs/next-navigation.ts"),
};
const mode = process.argv[2] ?? "after";
const after = mode === "after";
const web = join(root, "apps/web");
const work = mkdtempSync(join(tmpdir(), "title-fallback-"));
const bundle = join(work, "bundle.cjs");
await esbuild.build({
  entryPoints: [join(here, "entry.tsx")],
  outfile: bundle,
  bundle: true,
  platform: "node",
  format: "cjs",
  jsx: "automatic",
  tsconfig: join(web, "tsconfig.json"),
  loader: {
    ".css": "empty",
    ".webp": "dataurl",
    ".png": "dataurl",
    ".jpg": "dataurl",
    ".svg": "dataurl",
  },
  define: { "process.env.NODE_ENV": '"production"' },
  nodePaths: [join(web, "node_modules"), join(root, "node_modules")],
  plugins: [
    {
      name: "stubs",
      setup(b) {
        b.onResolve({ filter: /^server-only$/ }, () => ({
          path: "server-only",
          namespace: "empty",
        }));
        b.onLoad({ filter: /.*/, namespace: "empty" }, () => ({ contents: "" }));
        b.onResolve({ filter: /^next\/(link|image|navigation)$/ }, (a) => ({ path: map[a.path] }));
      },
    },
  ],
  logLevel: "warning",
});
const { renderPage } = require(bundle);
const globals = join(web, "src/app/globals.css");
const css = (
  await postcss([tailwind({ base: web })]).process(readFileSync(globals, "utf8"), { from: globals })
).css;
const FAIL = () => {
  for (const el of document.querySelectorAll("[data-title-picture]")) el.remove();
  const marker = document.createElement("span");
  marker.hidden = true;
  marker.setAttribute("data-title-picture-failed", "");
  document.querySelector("header[data-variant]")?.prepend(marker);
};
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);
mkdirSync(out, { recursive: true });
// The Bid info page is the same on main and on the branch, so only `after` is kept for it.
for (const kind of mode === "before" ? ["art"] : ["info", "art"]) {
  const html = renderPage(kind, after);
  for (const theme of ["light", "dark"]) {
    writeFileSync(
      join(work, "p.html"),
      `<!doctype html><html lang="en" class="${theme === "dark" ? "dark" : ""}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body>${html}</body></html>`,
    );
    for (const width of [1440, 375]) {
      const ctx = await browser.newContext({
        viewport: { width, height: 800 },
        colorScheme: theme,
      });
      const tab = await ctx.newPage();
      await tab.goto(pathToFileURL(join(work, "p.html")).href);
      await tab.evaluate(FAIL);
      await tab.screenshot({ path: join(out, `${kind}-failed-${mode}-${width}-${theme}.png`) });
      await ctx.close();
    }
  }
}
await browser.close();
