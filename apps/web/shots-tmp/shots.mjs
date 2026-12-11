import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tailwind from "@tailwindcss/postcss";
import { build } from "esbuild";
import { chromium } from "playwright";
import postcss from "postcss";

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, "out");
mkdirSync(out, { recursive: true });

const bundled = resolve(out, "client.js");
await build({
  entryPoints: [resolve(here, "client.tsx")],
  bundle: true,
  platform: "browser",
  format: "iife",
  jsx: "automatic",
  outfile: bundled,
  define: { "process.env.NODE_ENV": '"production"' },
  nodePaths: [resolve(here, "../node_modules")],
  logLevel: "error",
});
const script = (await import("node:fs")).readFileSync(bundled, "utf8");

const cssIn = `
@import "tailwindcss";
@import "@auction/branding/brand-primitives.css" layer(base);
@import "@auction/branding/lax-system.css" layer(base);
@import "@auction/ui/lax-theme.css";
@import "@auction/branding/lax-radius.css";
@source "../../../packages/ui/src/**/*.{ts,tsx}";
@source "./client.tsx";
@custom-variant dark (&:where(.dark, .dark *));
html { background: var(--lax-page); color: var(--lax-fg); font-family: ui-sans-serif, system-ui, sans-serif; }
html.dark { color-scheme: dark; }
html:not(.dark) { color-scheme: light; }
`;
const cssFile = resolve(here, "in.css");
writeFileSync(cssFile, cssIn);
const css = (await postcss([tailwind()]).process(cssIn, { from: cssFile })).css;

const browser = await chromium.launch();
for (const density of ["client", "staff"]) {
  for (const theme of ["light", "dark"]) {
    for (const [name, width] of [
      ["1440", 1440],
      ["375", 375],
    ]) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 } });
      const pg = await ctx.newPage();
      pg.on("pageerror", (e) => console.log("pageerror", e.message));
      await pg.setContent(
        `<!doctype html><html class="${theme === "dark" ? "dark" : ""}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body><div id="root"></div><script>window.__density=${JSON.stringify(density)}</script><script>${script.replaceAll("</script", "<\\/script")}</script></body></html>`,
      );
      await pg.waitForSelector("[data-sonner-toast]", { timeout: 10000 });
      await pg.waitForTimeout(1200);
      const height = await pg.evaluate(() => document.documentElement.scrollHeight);
      await pg.setViewportSize({ width, height: Math.min(height, 8000) });
      await pg.hover("[data-sonner-toaster] [data-sonner-toast]").catch(() => {});
      await pg.waitForTimeout(800);
      await pg.screenshot({
        path: resolve(out, `kit4-${density}-${theme}-${name}.png`),
        fullPage: true,
      });
      await ctx.close();
    }
  }
}
await browser.close();
console.log("done");
