// Draws the changed lax bid screens from the real components with made-up data, at 1440 and 375,
// light and dark, and writes `{scenario}-{width}-{theme}.png` next to this folder. Run from the
// repo root after `pnpm install` and a build of the workspace packages:
//   CHROMIUM_PATH=<chromium binary, optional> node docs/design/screenshots/polish-pack-bid-public/harness/run.mjs [scenario ...]
// The components run in the browser (hydrated), so the scroll rows measure and show their fades
// and arrows. Only next/link, next/image and next/navigation are stubbed.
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
const web = join(root, "apps/web");
const work = mkdtempSync(join(tmpdir(), "polish-pack-"));
const map = {
  "next/link": join(here, "stubs/next-link.tsx"),
  "next/image": join(here, "stubs/next-image.tsx"),
  "next/navigation": join(here, "stubs/next-navigation.ts"),
};
const stubModules = [
  // Per-lot bidder state reads the viewer's bids over the network: nothing to show signed out.
  "@/components/lot-card/lot-card-bidder-state",
];
const bundle = join(work, "bundle.js");
await esbuild.build({
  entryPoints: [join(here, "entry.tsx")],
  outfile: bundle,
  bundle: true,
  platform: "browser",
  format: "iife",
  jsx: "automatic",
  tsconfig: join(web, "tsconfig.json"),
  loader: {
    ".css": "empty",
    ".webp": "dataurl",
    ".png": "dataurl",
    ".jpg": "dataurl",
    ".svg": "dataurl",
  },
  define: { "process.env.NODE_ENV": '"production"', "process.env": "{}", global: "globalThis" },
  banner: { js: 'var process = { env: {}, platform: "browser" };' },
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
        b.onResolve({ filter: /lot-card-bidder-state$/ }, () => ({
          path: "bidder",
          namespace: "bidder",
        }));
        b.onLoad({ filter: /.*/, namespace: "bidder" }, () => ({
          contents: "export const LotCardBidderState = () => null;",
          loader: "js",
        }));
      },
    },
  ],
  logLevel: "warning",
});
void stubModules;
const globals = join(web, "src/app/globals.css");
const css = (
  await postcss([tailwind({ base: web })]).process(readFileSync(globals, "utf8"), { from: globals })
).css;
const script = readFileSync(bundle, "utf8");
const bundleUrl = pathToFileURL(bundle).href;

const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);
const probe = await browser.newPage();
await probe.goto("about:blank");
await probe.addScriptTag({ content: script });
const all = await probe.evaluate(() => globalThis.SCENARIO_IDS);
await probe.close();
const wanted = process.argv.slice(2).length ? process.argv.slice(2) : all;
mkdirSync(out, { recursive: true });
const facts = [];
for (const id of wanted) {
  for (const theme of ["light", "dark"]) {
    writeFileSync(
      join(work, "p.html"),
      `<!doctype html><html lang="en" class="${theme === "dark" ? "dark" : ""}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><div id="root"></div><script src="${bundleUrl}"></script><script>mount(${JSON.stringify(id)}, document.getElementById("root"))</script></body></html>`,
    );
    for (const width of [1440, 375]) {
      const ctx = await browser.newContext({
        viewport: { width, height: 900 },
        colorScheme: theme,
        // A phone is a touch screen: no hover, a coarse pointer. A laptop is the opposite.
        hasTouch: width < 600,
        isMobile: width < 600,
      });
      const tab = await ctx.newPage();
      tab.on("pageerror", (e) => console.warn(`PAGEERROR ${id}:`, e.message.slice(0, 300)));
      await tab.goto(pathToFileURL(join(work, "p.html")).href);
      await tab.evaluate(() => document.fonts.ready);
      await tab.waitForTimeout(500);
      if (id === "search-chips-scrolled") {
        await tab.evaluate(() => {
          const row = document.querySelector("[data-scroll-row]");
          row.scrollLeft = 260;
        });
        await tab.waitForTimeout(200);
      }
      const overflowX = await tab.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      if (overflowX) console.warn(`WARN ${id} ${width} ${theme}: page scrolls sideways`);
      if (id === "sale-hero") {
        facts.push(
          await tab
            .evaluate(() => {
              const hero = document.querySelector("header .grid");
              const first = document.querySelector("[data-first-section]");
              return {
                id: "sale-hero",
                heroContentToFirstSectionTop: Math.round(
                  first.getBoundingClientRect().top - hero.getBoundingClientRect().bottom,
                ),
              };
            })
            .then((f) => ({ ...f, width, theme })),
        );
      }
      await tab.screenshot({ path: join(out, `${id}-${width}-${theme}.png`), fullPage: true });
      await ctx.close();
    }
  }
}
await browser.close();
if (facts.length) console.log(JSON.stringify(facts));
