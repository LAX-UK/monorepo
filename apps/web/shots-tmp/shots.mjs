import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tailwind from "@tailwindcss/postcss";
import { build } from "esbuild";
import { chromium } from "playwright";
import postcss from "postcss";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../..");
const out = process.env.SHOTS_OUT ? resolve(process.env.SHOTS_OUT) : resolve(here, "out");
mkdirSync(out, { recursive: true });

const uiSrc = resolve(repo, "packages/ui/src");
const tryFiles = (base) =>
  [`${base}.tsx`, `${base}.ts`, `${base}/index.tsx`, `${base}/index.ts`].find((file) =>
    existsSync(file),
  );
/** The kit from source, so the shots show this branch without building the package. */
const kitFromSource = {
  name: "kit-from-source",
  setup(b) {
    b.onResolve({ filter: /^@auction\/ui\/lax$/ }, () => ({
      path: resolve(uiSrc, "lax/index.ts"),
    }));
    b.onResolve({ filter: /^@auction\/ui\/lax\// }, (args) => {
      const file = tryFiles(resolve(uiSrc, args.path.replace("@auction/ui/", "")));
      return file ? { path: file } : undefined;
    });
    b.onResolve({ filter: /^@auction\/ui\/components\// }, (args) => {
      const file = tryFiles(resolve(uiSrc, "components/ui", args.path.split("/").pop()));
      return file ? { path: file } : undefined;
    });
    b.onResolve({ filter: /^@auction\/ui\/lib\/utils$/ }, () => ({
      path: resolve(uiSrc, "lib/utils.ts"),
    }));
  },
};

const bundled = resolve(out, "client.js");
await build({
  entryPoints: [resolve(here, "client.tsx")],
  bundle: true,
  platform: "browser",
  format: "iife",
  jsx: "automatic",
  outfile: bundled,
  plugins: [kitFromSource],
  define: { "process.env.NODE_ENV": '"production"' },
  nodePaths: [resolve(here, "../node_modules"), resolve(repo, "node_modules")],
  logLevel: "error",
});
const script = readFileSync(bundled, "utf8");

const cssIn = `
@import "tailwindcss";
@import "@auction/branding/brand-primitives.css" layer(base);
@import "@auction/branding/lax-system.css" layer(base);
@import "@auction/ui/lax-theme.css";
@import "@auction/branding/lax-radius.css";
@import "@auction/staff-ui/theme.css";
@source "../../../packages/ui/src/**/*.{ts,tsx}";
@source "../../../packages/staff-ui/src/**/*.{ts,tsx}";
@source "../src/components/admin/kit/*.tsx";
@source "./client.tsx";
@custom-variant dark (&:where(.dark, .dark *));
html { background: var(--lax-page); color: var(--lax-fg); font-family: ui-sans-serif, system-ui, sans-serif; }
html.dark { color-scheme: dark; }
html:not(.dark) { color-scheme: light; }
`;
const cssFile = resolve(here, "in.css");
writeFileSync(cssFile, cssIn);
const css = (await postcss([tailwind()]).process(cssIn, { from: cssFile })).css;

const OVERLAYS = [
  ["dialog-440", "Dialog 440"],
  ["dialog-560", "Dialog 560"],
  ["dialog-960", "Dialog 960"],
  ["panel-480", "Side panel 480"],
  ["panel-640", "Side panel 640"],
];

const browser = await chromium.launch();
for (const theme of ["light", "dark"]) {
  for (const [name, width] of [
    ["1440", 1440],
    ["375", 375],
  ]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 } });
    const pg = await ctx.newPage();
    pg.on("pageerror", (e) => console.log("pageerror", e.message));
    await pg.setContent(
      `<!doctype html><html class="${theme === "dark" ? "dark" : ""}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body><div id="root"></div><script>${script.replaceAll("</script", "<\\/script")}</script></body></html>`,
    );
    await pg.waitForSelector("[data-siblings]", { timeout: 10000 });
    await pg.waitForTimeout(800);
    const height = await pg.evaluate(() => document.documentElement.scrollHeight);
    await pg.setViewportSize({ width, height: Math.min(height, 9000) });
    await pg.waitForTimeout(400);
    await pg.screenshot({ path: resolve(out, `kit5-${theme}-${name}.png`), fullPage: true });
    await pg.setViewportSize({ width, height: 900 });
    // The sheet holds its menus open; hide them so they do not sit over the overlays.
    await pg.addStyleTag({
      content: "[data-radix-popper-content-wrapper]{display:none!important}",
    });
    for (const [slug, label] of OVERLAYS) {
      await pg.getByRole("button", { name: label }).first().click();
      await pg.waitForTimeout(700);
      await pg.screenshot({ path: resolve(out, `kit5-${theme}-${name}-${slug}.png`) });
      await pg.keyboard.press("Escape");
      await pg.waitForTimeout(500);
    }
    await ctx.close();
  }
}
await browser.close();
console.log("done");
