import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tailwind from "@tailwindcss/postcss";
import { build } from "esbuild";
import { chromium } from "playwright";
import postcss from "postcss";

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, "out");
mkdirSync(out, { recursive: true });

async function bundle(entry) {
  const file = resolve(out, `${entry.replace(".tsx", "")}.js`);
  await build({
    entryPoints: [resolve(here, entry)],
    bundle: true,
    platform: "browser",
    format: "iife",
    jsx: "automatic",
    outfile: file,
    define: { "process.env.NODE_ENV": '"production"' },
    nodePaths: [resolve(here, "../node_modules")],
    logLevel: "error",
  });
  return readFileSync(file, "utf8");
}

async function stylesheet(path) {
  const from = resolve(here, path);
  const result = await postcss([tailwind()]).process(readFileSync(from, "utf8"), { from });
  return result.css;
}

const pages = [
  { name: "kit", entry: "web-fixture.tsx", css: "../src/app/globals.css", hash: "kit" },
  { name: "dialog", entry: "web-fixture.tsx", css: "../src/app/globals.css", hash: "dialog" },
  { name: "enquiry", entry: "art-fixture.tsx", css: "../../art/src/app/base.css", hash: "enquiry" },
];
const bundles = {};
const sheets = {};
const browser = await chromium.launch();
for (const page of pages) {
  bundles[page.entry] ??= await bundle(page.entry);
  sheets[page.css] ??= await stylesheet(page.css);
  for (const theme of ["light", "dark"]) {
    for (const width of [1440, 375]) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 } });
      const pg = await ctx.newPage();
      pg.on("pageerror", (error) => console.log("pageerror", page.name, error.message));
      const html = `<!doctype html><html class="${theme === "dark" ? "dark" : ""}"><head><meta charset="utf-8"><style>${sheets[page.css]}</style></head><body><div id="root"></div></body></html>`;
      await pg.setContent(html);
      await pg.evaluate((hash) => history.replaceState(null, "", `#${hash}`), page.hash);
      await pg.addScriptTag({ content: bundles[page.entry] });
      await pg.waitForTimeout(600);
      await pg.screenshot({
        path: resolve(out, `${page.name}-${theme}-${width}.png`),
        fullPage: page.name !== "dialog",
      });
      await ctx.close();
    }
  }
}
await browser.close();
console.log("done");
