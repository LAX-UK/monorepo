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

const bundled = resolve(out, "fixture.mjs");
await build({
  entryPoints: [resolve(here, "fixture.tsx")],
  bundle: true,
  platform: "node",
  format: "esm",
  jsx: "automatic",
  outfile: bundled,
  external: ["react", "react-dom", "react-dom/server", "lucide-react"],
  nodePaths: [resolve(here, "../node_modules")],
});
const { page } = await import(bundled);
const body = page();

const cssIn = `
@import "tailwindcss";
@import "@auction/branding/brand-primitives.css" layer(base);
@import "@auction/branding/lax-system.css" layer(base);
@import "@auction/ui/lax-theme.css";
@import "@auction/branding/lax-radius.css";
@source "../../../packages/ui/src/**/*.{ts,tsx}";
@source "../../../packages/marketing-ui/src/marketing-form-error-summary.tsx";
@source "./fixture.tsx";
@custom-variant dark (&:where(.dark, .dark *));
html { background: var(--lax-page); color: var(--lax-fg); font-family: ui-sans-serif, system-ui, sans-serif; }
html.dark { color-scheme: dark; }
html:not(.dark) { color-scheme: light; }
`;
const cssFile = resolve(here, "in.css");
writeFileSync(cssFile, cssIn);
const css = (await postcss([tailwind()]).process(cssIn, { from: cssFile })).css;

const browser = await chromium.launch();
for (const theme of ["light", "dark"]) {
  for (const [name, width] of [
    ["1440", 1440],
    ["375", 375],
  ]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 } });
    const pg = await ctx.newPage();
    await pg.setContent(
      `<!doctype html><html class="${theme === "dark" ? "dark" : ""}"><head><meta charset="utf-8"><style>${css}</style></head><body>${body}</body></html>`,
    );
    await pg.screenshot({
      path: resolve(out, `error-summary-${theme}-${name}.png`),
      fullPage: true,
    });
    await ctx.close();
  }
}
await browser.close();
console.log("done");
