#!/usr/bin/env node
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
/**
 * Before/after shots of the lax bid Home header (logo, nav tabs) and a page with tabs, drawn by
 * the real components (bundled with esbuild, styled by the web app's Tailwind setup and tokens).
 * Works on a checkout before and after the kit file renames: it finds `bid-logo.tsx` or
 * `lax-logo.tsx`, and `tab-nav.tsx` or the old `tabs.tsx`, whichever exists.
 *
 * Usage: node scripts/dev/kit-naming-shots.mjs --root <repo checkout> --out <dir> [--chromium <path>]
 */
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const argv = process.argv.slice(2);
const opt = (n) => (argv.indexOf(n) >= 0 ? argv[argv.indexOf(n) + 1] : undefined);
const ROOT = path.resolve(opt("--root") ?? path.join(import.meta.dirname, "../.."));
const outDir = path.resolve(opt("--out") ?? "kit-naming-shots");
mkdirSync(outDir, { recursive: true });
const require = createRequire(path.join(ROOT, "apps/web/package.json"));
const work = mkdtempSync(path.join(tmpdir(), "kit-naming-"));
const pick = (...candidates) => {
  const found = candidates.find((file) => existsSync(path.join(ROOT, file)));
  if (!found) throw new Error(`none of ${candidates.join(", ")} exists`);
  return path.join(ROOT, found);
};
const logoFile = pick(
  "apps/web/src/components/layout/bid-logo.tsx",
  "apps/web/src/components/layout/lax-logo.tsx",
);
const logoName = logoFile.endsWith("bid-logo.tsx") ? "BidLogo" : "LaxLogo";
const tabNavFile = pick("packages/ui/src/lax/tab-nav.tsx", "packages/ui/src/lax/tabs.tsx");
const tabsFile = pick("packages/ui/src/lax/tab-panels.tsx", "packages/ui/src/lax/tabs.tsx");

const entry = `
import React from "react";
import { createRoot } from "react-dom/client";
import { ${logoName} as Logo } from ${JSON.stringify(logoFile)};
import { TabNav } from ${JSON.stringify(tabNavFile)};
import { Tabs } from ${JSON.stringify(tabsFile)};
const which = new URLSearchParams(location.search).get("c");
const Link = ({ href, children, ...rest }) => <a href={href} {...rest}>{children}</a>;
const nav = [
  { id: "sales", label: "Sales", href: "#sales" },
  { id: "lots", label: "Lots", href: "#lots", count: 24 },
  { id: "results", label: "Results", href: "#results" },
];
const tabs = [
  { id: "a", label: "Live", detail: "Closes 14:30", panel: <p>Live lots</p> },
  { id: "b", label: "Upcoming", detail: "12 lots", panel: <p>Upcoming lots</p> },
  { id: "c", label: "Past", detail: "Ended 3 May", panel: <p>Past lots</p> },
];
function App() {
  if (which === "header")
    return (
      <header style={{padding:"12px 16px"}} className="flex items-center justify-between border-b border-outline-variant bg-surface">
        <Logo variant="header" />
        <span className="text-sm">Sign in</span>
      </header>
    );
  return (
    <div style={{padding:16}}>
      <TabNav items={nav} activeId="lots" label="Sections" Link={Link} />
      <div style={{height:24}} />
      <Tabs items={tabs} value="a" onValueChange={() => {}} label="Sales" />
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
`;
try {
  writeFileSync(path.join(work, "entry.tsx"), entry);
  for (const f of ["logo.svg", "logo-light.svg"])
    copyFileSync(path.join(ROOT, "apps/web/public", f), path.join(work, f));
  const esbuild = require("esbuild");
  await esbuild.build({
    entryPoints: [path.join(work, "entry.tsx")],
    bundle: true,
    outfile: path.join(work, "bundle.js"),
    jsx: "automatic",
    alias: { "@": path.join(ROOT, "apps/web/src") },
    banner: { js: 'var process = { env: { NODE_ENV: "development" } };' },
    define: { "process.env.NODE_ENV": '"development"' },
    nodePaths: [
      path.join(ROOT, "apps/web/node_modules"),
      path.join(ROOT, "packages/ui/node_modules"),
      path.join(ROOT, "node_modules"),
    ],
    logLevel: "error",
  });
  const postcss = require("postcss");
  const tailwind = require("@tailwindcss/postcss");
  const globals = path.join(ROOT, "apps/web/src/app/globals.css");
  const css = `${readFileSync(globals, "utf8")}\n@source "${path.join(ROOT, "packages/ui/src/lax")}";\n@source "${path.join(work, "entry.tsx")}";\n`;
  writeFileSync(
    path.join(work, "fixture.css"),
    (await postcss([tailwind()]).process(css, { from: globals })).css,
  );
  const page = (theme) =>
    `<!doctype html><html lang="en" class="${theme === "dark" ? "dark" : ""}" data-lax-density="client"><head><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"></head><body class="bg-page-bg text-on-surface"><div id="root"></div><script src="bundle.js"></script></body></html>`;
  const { chromium } = require("playwright");
  const exe = opt("--chromium") ?? process.env.LAX_SHOTS_CHROMIUM;
  const types = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".css": "text/css",
    ".svg": "image/svg+xml",
  };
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
  for (const theme of ["light", "dark"]) {
    writeFileSync(path.join(work, "index.html"), page(theme));
    for (const width of [1440, 375]) {
      const ctx = await browser.newContext({
        viewport: { width, height: 360 },
        deviceScaleFactor: 1,
        colorScheme: theme,
        reducedMotion: "reduce",
      });
      const p = await ctx.newPage();
      for (const c of ["header", "tabs"]) {
        await p.goto(`${origin}/index.html?c=${c}`);
        await p.waitForLoadState("networkidle");
        await p.evaluate(() => document.fonts.ready);
        await p.waitForTimeout(300);
        await p.screenshot({ path: path.join(outDir, `${c}-${width}-${theme}.png`) });
      }
      await ctx.close();
    }
  }
  await browser.close();
  server.close();
} finally {
  if (!process.env.KEEP) rmSync(work, { recursive: true, force: true });
}
