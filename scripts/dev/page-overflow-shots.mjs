#!/usr/bin/env node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
/**
 * Proof shots of the page overflow clip. Draws the real lax account shell (`AccountFrame`, from
 * source, styled by the account's Tailwind setup and tokens) around a page that holds one
 * deliberately wide element, at 375 and 1440, light and dark. `--before` swaps the shared page body
 * for a plain div, which is how the shell was before the clip. Prints the page's scroll width and
 * the elements that stick out past the screen's right edge.
 *
 * Usage: node scripts/dev/page-overflow-shots.mjs [--before] [--out <dir>] [--chromium <path>]
 */
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const argv = process.argv.slice(2);
const opt = (n) => (argv.indexOf(n) >= 0 ? argv[argv.indexOf(n) + 1] : undefined);
const before = argv.includes("--before");
const ROOT = path.resolve(import.meta.dirname, "../..");
const ACCOUNT = path.join(ROOT, "apps/account");
const MUI = path.join(ROOT, "packages/marketing-ui/src");
const outDir = path.resolve(
  opt("--out") ?? path.join(ROOT, "docs/design/screenshots/page-overflow-clip"),
);
mkdirSync(outDir, { recursive: true });
const require = createRequire(path.join(ACCOUNT, "package.json"));
const work = mkdtempSync(path.join(tmpdir(), "page-overflow-"));
const stubs = (name) => path.join(import.meta.dirname, "stubs", name);

const entry = `
import React from "react";
import { createRoot } from "react-dom/client";
import { AccountFrame } from ${JSON.stringify(path.join(ACCOUNT, "src/components/shell/account-frame.tsx"))};
import { buildAccountNav, buildProductBar } from ${JSON.stringify(path.join(ACCOUNT, "src/server/domain/account-nav.vm.ts"))};
const support = {
  helpCentre: "#help", contact: "#contact", terms: "#terms",
  privacyPolicy: "#privacy", legalIndex: "#legal", cookies: "#cookies",
};
const config = { bidPublicUrl: "#bid", laxArtPublicUrl: "#art", shopPublicUrl: "#shop" };
createRoot(document.getElementById("root")).render(
  <AccountFrame
    viewer={{ displayName: "Sample Person", name: "Sample Person", email: "person@example.com" }}
    nav={buildAccountNav({ support })}
    products={buildProductBar(config)}
    support={support}
  >
    <h1 className="text-2xl font-semibold">Settings</h1>
    <p>One stray wide element sits below. It must not make the page scroll sideways.</p>
    <div data-wide="" className="h-24 w-[640px] shrink-0 rounded-lg bg-primary-container p-4">
      A fixed 640px wide box
    </div>
  </AccountFrame>,
);
`;

const plainBody = `
import React from "react";
export function MarketingPageBody({ children, className, ...rest }) {
  return <div className={className} {...rest}>{children}</div>;
}
`;

try {
  writeFileSync(path.join(work, "entry.tsx"), entry);
  writeFileSync(path.join(work, "plain-body.tsx"), plainBody);
  const esbuild = require("esbuild");
  const map = {
    "next/link": stubs("next-link.tsx"),
    "next/image": stubs("next-image.tsx"),
    "next/navigation": stubs("next-navigation.ts"),
  };
  await esbuild.build({
    entryPoints: [path.join(work, "entry.tsx")],
    bundle: true,
    outfile: path.join(work, "bundle.js"),
    jsx: "automatic",
    tsconfig: path.join(ACCOUNT, "tsconfig.json"),
    banner: { js: 'var process = { env: { NODE_ENV: "development" } };' },
    define: { "process.env.NODE_ENV": '"development"' },
    nodePaths: [path.join(ACCOUNT, "node_modules"), path.join(ROOT, "node_modules")],
    loader: { ".css": "empty", ".svg": "dataurl", ".png": "dataurl", ".webp": "dataurl" },
    plugins: [
      {
        name: "stubs",
        setup(b) {
          b.onResolve({ filter: /^next\/(link|image|navigation)$/ }, (a) => ({
            path: map[a.path],
          }));
          b.onResolve({ filter: /^@auction\/marketing-ui$/ }, () => ({
            path: path.join(MUI, "index.ts"),
          }));
          if (before) {
            b.onResolve({ filter: /marketing-page-body(\.js)?$/ }, () => ({
              path: path.join(work, "plain-body.tsx"),
            }));
          }
        },
      },
    ],
    logLevel: "error",
  });
  const postcss = require("postcss");
  const tailwind = require("@tailwindcss/postcss");
  const css = `@import "${path.join(ACCOUNT, "src/app/globals.css")}";\n@source "${path.join(work, "entry.tsx")}";\n@source "${path.join(ACCOUNT, "src")}";\n`;
  writeFileSync(
    path.join(work, "fixture.css"),
    (
      await postcss([tailwind({ base: ACCOUNT })]).process(css, {
        from: path.join(ACCOUNT, "src/app/x.css"),
      })
    ).css,
  );
  const page = (theme) =>
    `<!doctype html><html lang="en-GB" class="${theme === "dark" ? "dark" : ""}" data-lax-density="client"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="fixture.css"></head><body><div id="root"></div><script src="bundle.js"></script></body></html>`;
  const { chromium } = require("playwright");
  const exe = opt("--chromium") ?? process.env.LAX_SHOTS_CHROMIUM;
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
  const server = createServer((req, res) => {
    const name = new URL(req.url, "http://x").pathname.replace(/^\/$/, "/index.html");
    try {
      res.setHeader("content-type", types[path.extname(name)] ?? "application/octet-stream");
      res.end(readFileSync(path.join(work, path.basename(name))));
    } catch {
      res.statusCode = 404;
      res.end();
    }
  }).listen(0);
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  const tag = before ? "before" : "after";
  for (const theme of ["light", "dark"]) {
    writeFileSync(path.join(work, "index.html"), page(theme));
    for (const width of [375, 1440]) {
      const ctx = await browser.newContext({
        viewport: { width, height: 800 },
        isMobile: width < 500,
        hasTouch: width < 500,
        deviceScaleFactor: 1,
        colorScheme: theme,
        reducedMotion: "reduce",
      });
      const p = await ctx.newPage();
      await p.goto(`${origin}/index.html`);
      await p.waitForLoadState("networkidle");
      await p.evaluate(() => document.fonts.ready);
      const report = await p.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const out = [...document.body.querySelectorAll("*")]
          .filter((e) => e.getBoundingClientRect().right > vw + 0.5)
          .map((e) => `${e.tagName.toLowerCase()}${e.dataset.wide === "" ? "[data-wide]" : ""}`);
        return {
          scrollWidth: document.documentElement.scrollWidth,
          viewport: vw,
          past: out.slice(0, 5),
        };
      });
      console.log(tag, theme, width, JSON.stringify(report));
      await p.screenshot({ path: path.join(outDir, `account-${tag}-${width}-${theme}.png`) });
      await ctx.close();
    }
  }
  await browser.close();
  server.close();
} finally {
  rmSync(work, { recursive: true, force: true });
}
