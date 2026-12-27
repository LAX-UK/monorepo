#!/usr/bin/env node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
/**
 * Proof shots of Bid admin Home keeping itself fresh (H25): the live strip, the KPI band and the
 * charts, each inside the real `HomeRefreshZone`, drawn from sample figures (bundled with esbuild,
 * styled by the web app's Tailwind setup and tokens). The page's clock is Playwright's, so the
 * real timers run: fresh (just drawn), stale (two minutes on, "updated 14:32"), refreshing (a slow
 * read in flight) and error (a refresh failed, figures kept). 1440 and 375, light and dark.
 *
 * Usage: node scripts/dev/home-freshness-shots.mjs [--out <dir>] [--chromium <path>]
 */
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const argv = process.argv.slice(2);
const opt = (n) => (argv.indexOf(n) >= 0 ? argv[argv.indexOf(n) + 1] : undefined);
const ROOT = path.resolve(import.meta.dirname, "../..");
const outDir = path.resolve(
  opt("--out") ?? path.join(ROOT, "docs/design/screenshots/bid-admin-home-freshness"),
);
mkdirSync(outDir, { recursive: true });
const require = createRequire(path.join(ROOT, "apps/web/package.json"));
const work = mkdtempSync(path.join(tmpdir(), "home-freshness-"));

const entry = `
import React from "react";
import { createRoot } from "react-dom/client";
import { PlainLink } from "@auction/ui/lax/link";
import { buildHomeModel } from "@/lib/admin/home/home-model";
import { homeReady } from "@/lib/admin/home/home-load";
import { DEFAULT_HOME_URL_STATE } from "@/lib/admin/home/home-url-state";
import { HOME_REFRESH_EVERY_MS } from "@/lib/admin/home/home-refresh-plan";
import { HomeRefreshZone } from "@/components/admin/home/home-refresh-zone";
import { HomeKpiBandView } from "@/components/admin/home/home-kpi-band";
import { HomeChartsRowView } from "@/components/admin/home/home-charts-row";
import { LiveStrip } from "@/components/admin/home/live-strip";
import { HOME_KIT_ROLES } from "@/components/admin/home/home-kit-roles";
import { HOME_FIXTURE_NOW, homeMetricsFixture } from "@/components/admin/home/home-metrics-fixtures";
import { homeWorkLoaders } from "@/components/admin/home/home-summary-fixtures";

const scene = new URLSearchParams(location.search).get("s");
const kit = HOME_KIT_ROLES.find((role) => role.id === "administrator");
const now = HOME_FIXTURE_NOW;
const state = DEFAULT_HOME_URL_STATE;
const model = buildHomeModel({ staffRoles: [...kit.roles] }, state, {
  ...homeWorkLoaders(kit, "ready"),
  metrics: async (s) => homeReady(homeMetricsFixture(s, { now, generatedAt: now })),
});
const block = (id) => model.blocks.find((b) => b.id === id);
// A refresh that fails, or one that never answers: the two things the shots need.
const refresh = scene === "error" ? async () => ({ status: "failed" }) : () => new Promise(() => {});

async function App() {
  const strip = block("liveStrip");
  const band = block("kpiBand");
  const charts = block("chartsRow");
  const [stripLoad, metrics] = await Promise.all([strip.load(), band.load()]);
  const zone = (b, children) => (
    <HomeRefreshZone blockId={b.id} state={state} everyMs={HOME_REFRESH_EVERY_MS[b.id]} nowMs={now.getTime()} refresh={refresh}>
      {children}
    </HomeRefreshZone>
  );
  return (
    <main style={{ maxWidth: 1360, margin: "0 auto", padding: 16 }} className="flex flex-col gap-6">
      {zone(strip, <LiveStrip load={stripLoad} variant={strip.variant} showHammer={strip.showHammer} now={now} Link={PlainLink} />)}
      {zone(band, <HomeKpiBandView block={band} state={state} load={metrics} now={now} Link={PlainLink} StateLink={PlainLink} />)}
      {zone(charts, <HomeChartsRowView block={charts} state={state} departmentFilter={model.departmentFilter} load={metrics} now={now} Link={PlainLink} StateLink={PlainLink} />)}
    </main>
  );
}
App().then((tree) => createRoot(document.getElementById("root")).render(tree));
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
  // Minutes the page's clock runs on before the shot, and the extra second a slow read needs.
  const scenes = {
    fresh: [0],
    stale: [135_000],
    refreshing: [5 * 60_000 + 15_000, 1_500],
    error: [5 * 60_000 + 15_000],
  };
  for (const theme of ["light", "dark"]) {
    writeFileSync(path.join(work, "index.html"), page(theme));
    for (const width of [1440, 375]) {
      const ctx = await browser.newContext({
        viewport: { width, height: width === 375 ? 700 : 900 },
        deviceScaleFactor: 1,
        colorScheme: theme,
        reducedMotion: "reduce",
      });
      for (const [name, steps] of Object.entries(scenes)) {
        const p = await ctx.newPage();
        await p.clock.install({ time: new Date("2026-12-21T14:32:00Z") });
        await p.goto(`${origin}/index.html?s=${name}`);
        await p.waitForSelector("[data-home-block='kpiBand']");
        await p.evaluate(() => document.fonts.ready);
        for (const step of steps) if (step > 0) await p.clock.runFor(step);
        await p.waitForTimeout(300);
        await p.screenshot({
          path: path.join(outDir, `freshness-${name}-${width}-${theme}.png`),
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
