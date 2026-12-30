// Draws Finance › Bank refunds (the row's actions, and Approve answered 429) at 1440 and 375, light
// and dark, from the real components over sample refunds. Only the server actions are replaced.
//   node docs/design/screenshots/bank-refund-followups/harness/run.mjs --prefix before|after [--out <dir>]
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../../..");
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args.splice(at, 2)[1] : fallback;
};
const out = resolve(flag("out", resolve(here, "..")));
const prefix = flag("prefix", "after");
const web = join(root, "apps/web");
const require = createRequire(join(root, "package.json"));
const esbuild = require("esbuild");
const postcss = require("postcss");
const tailwind = require("@tailwindcss/postcss");
const { chromium } = require("playwright");

const stub = (f) => join(here, "stubs", f);
const alias = {
  name: "alias",
  setup(build) {
    build.onResolve({ filter: /^next\/link$/ }, () => ({ path: stub("next-link.tsx") }));
    build.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: stub("next-navigation.ts") }));
    build.onResolve({ filter: /^server-only$/ }, () => ({ path: stub("next-navigation.ts") }));
    build.onResolve({ filter: /^@\/lib\/actions\/admin\/admin-bank-refunds$/ }, () => ({
      path: stub("bank-refund-server-actions.ts"),
    }));
    build.onResolve({ filter: /^@\// }, (a) =>
      build.resolve(`./${a.path.slice(2)}`, { resolveDir: join(web, "src"), kind: a.kind }),
    );
  },
};

const work = mkdtempSync(join(tmpdir(), "bank-refund-followups-"));
await esbuild.build({
  entryPoints: [join(here, "entry.tsx")],
  outfile: join(work, "bundle.js"),
  bundle: true,
  platform: "browser",
  format: "iife",
  jsx: "automatic",
  tsconfig: join(web, "tsconfig.json"),
  loader: { ".css": "empty" },
  define: { "process.env.NODE_ENV": '"production"' },
  banner: { js: "var process = { env: {} };" },
  nodePaths: [join(web, "node_modules"), join(root, "node_modules")],
  plugins: [alias],
  logLevel: "warning",
});
const globals = join(web, "src/app/globals.css");
const css = (
  await postcss([tailwind({ base: web })]).process(readFileSync(globals, "utf8"), { from: globals })
).css;

const steps = {
  "rate-limited": async (page) => {
    await page.getByRole("button", { name: /^Approve £/ }).click();
    await page.getByRole("alert").waitFor();
  },
};

const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);
mkdirSync(out, { recursive: true });
for (const state of ["row", "rate-limited"]) {
  for (const theme of ["light", "dark"]) {
    writeFileSync(
      join(work, "page.html"),
      `<!doctype html><html lang="en-GB" class="${theme === "dark" ? "dark" : ""}" data-staff-theme="${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body data-staff-ui="" class="min-h-screen bg-staff-canvas text-staff-fg antialiased"><div id="root"></div><script src="bundle.js"></script></body></html>`,
    );
    for (const width of [1440, 375]) {
      const ctx = await browser.newContext({
        viewport: { width, height: width === 375 ? 812 : 900 },
        colorScheme: theme,
        reducedMotion: "reduce",
      });
      await ctx.route("http://localhost:4173/**", async (route) => {
        const p = new URL(route.request().url()).pathname;
        try {
          await route.fulfill({ path: join(work, p === "/" ? "page.html" : p.slice(1)) });
        } catch {
          await route.fulfill({ status: 404, body: "" });
        }
      });
      const page = await ctx.newPage();
      page.on("pageerror", (e) => console.warn("  page error:", e.message));
      await page.goto("http://localhost:4173/page.html");
      await page.evaluate((s) => window.mountScenario(s), state);
      await page.getByRole("heading").first().waitFor();
      await page.waitForTimeout(500);
      await (steps[state] ?? (async () => {}))(page);
      await page.waitForTimeout(250);
      await page.screenshot({ path: join(out, `${prefix}-${state}-${width}-${theme}.png`) });
      await ctx.close();
    }
  }
  console.log(state);
}
await browser.close();
