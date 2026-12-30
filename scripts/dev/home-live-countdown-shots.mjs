#!/usr/bin/env node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
/**
 * Proof shots of the Bid admin Home live strip counting down (H25): the real strip with three sales
 * (a lot closing now, a first lot 42m 08s away, one 3h 28m away), drawn from sample figures. The
 * page's clock is Playwright's, so the real timers run: "start", then ten seconds on. 1440 and
 * 375, light and dark.
 *
 * Usage: node scripts/dev/home-live-countdown-shots.mjs [--out <dir>] [--chromium <path>]
 */
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const argv = process.argv.slice(2);
const opt = (n) => (argv.indexOf(n) >= 0 ? argv[argv.indexOf(n) + 1] : undefined);
const ROOT = path.resolve(import.meta.dirname, "../..");
const outDir = path.resolve(
  opt("--out") ?? path.join(ROOT, "docs/design/screenshots/bid-admin-home-live-countdown"),
);
mkdirSync(outDir, { recursive: true });
const require = createRequire(path.join(ROOT, "apps/web/package.json"));
const work = mkdtempSync(path.join(tmpdir(), "home-live-countdown-"));

const entry = `
import React from "react";
import { createRoot } from "react-dom/client";
import { PlainLink } from "@auction/ui/lax/link";
import { homeReady } from "@/lib/admin/home/home-load";
import { LiveStrip } from "@/components/admin/home/live-strip";
import { HOME_FIXTURE_NOW } from "@/components/admin/home/home-metrics-fixtures";
import { homeSalesFixture } from "@/components/admin/home/home-summary-fixtures";

const now = HOME_FIXTURE_NOW;
const rows = homeSalesFixture({ live: "both", operator: true }).filter((row) => row.live);
// Three sales: a lot closing now, a first lot 42m 08s away (seconds show) and one 3h 28m away.
const soon = {
  ...rows.find((row) => row.live.firstLotClosesAt),
  saleId: "prints-dec",
  title: "Prints and Multiples",
  live: {
    ...rows.find((row) => row.live.firstLotClosesAt).live,
    firstLotClosesAt: new Date(now.getTime() + (42 * 60 + 8) * 1000).toISOString(),
    bids: 188,
    bidders: 61,
  },
};
const load = homeReady({ rows: [...rows, soon], liveSales: 3 });
createRoot(document.getElementById("root")).render(
  <main style={{ maxWidth: 1360, margin: "0 auto", padding: 16 }}>
    <LiveStrip load={load} variant="full" showHammer={false} now={now} Link={PlainLink} />
  </main>,
);
`;
try {
  writeFileSync(path.join(work, "entry.tsx"), entry);
  writeFileSync(
    path.join(work, "next-navigation.js"),
    "export const useRouter = () => ({ refresh() {} });\n",
  );
  const esbuild = require("esbuild");
  await esbuild.build({
    entryPoints: [path.join(work, "entry.tsx")],
    bundle: true,
    outfile: path.join(work, "bundle.js"),
    jsx: "automatic",
    tsconfig: path.join(ROOT, "apps/web/tsconfig.json"),
    alias: { "next/navigation": path.join(work, "next-navigation.js") },
    banner: { js: 'var process = { env: { NODE_ENV: "development" } };' },
    define: { "process.env.NODE_ENV": '"development"' },
    nodePaths: [
      path.join(ROOT, "apps/web/node_modules"),
      path.join(ROOT, "packages/staff-ui/node_modules"),
      path.join(ROOT, "node_modules"),
    ],
    loader: { ".css": "empty" },
    logLevel: "error",
  });
  const postcss = require("postcss");
  const tailwind = require("@tailwindcss/postcss");
  const globals = path.join(ROOT, "apps/web/src/app/globals.css");
  const css = `${readFileSync(globals, "utf8")}\n@source "${path.join(work, "entry.tsx")}";\n`;
  writeFileSync(
    path.join(work, "fixture.css"),
    (
      await postcss([tailwind({ base: path.join(ROOT, "apps/web") })]).process(css, {
        from: globals,
      })
    ).css,
  );
  const page = (theme) =>
    `<!doctype html><html lang="en" class="${theme}" data-staff-theme="${theme}"><head><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"></head><body class="bg-staff-bg text-staff-fg"><div id="root"></div><script src="bundle.js"></script></body></html>`;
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
  // The page's clock starts at the fixture's time; each step is how far it runs before the shot.
  const scenes = { start: 0, "ticked-10s": 10_000 };
  for (const theme of ["light", "dark"]) {
    writeFileSync(path.join(work, "index.html"), page(theme));
    for (const width of [1440, 375]) {
      const ctx = await browser.newContext({
        viewport: { width, height: width === 375 ? 700 : 420 },
        deviceScaleFactor: 1,
        colorScheme: theme,
        reducedMotion: "reduce",
      });
      for (const [name, step] of Object.entries(scenes)) {
        const p = await ctx.newPage();
        await p.clock.install({ time: new Date("2026-12-21T14:32:00Z") });
        await p.goto(`${origin}/index.html`);
        await p.waitForSelector("[data-live-status]");
        await p.evaluate(() => document.fonts.ready);
        if (step > 0) await p.clock.runFor(step);
        await p.waitForTimeout(300);
        await p.screenshot({
          path: path.join(outDir, `live-countdown-${name}-${width}-${theme}.png`),
          fullPage: true,
        });
        await p.close();
      }
      await ctx.close();
    }
  }
  await browser.close();
  server.close();
} finally {
  if (!process.env.KEEP) rmSync(work, { recursive: true, force: true });
}
