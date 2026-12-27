#!/usr/bin/env node
/**
 * Before/after shots of a dialog, the tab panels and a preset card, drawn by the real kit
 * components (bundled with esbuild, styled by the web app's Tailwind setup and tokens).
 *
 * Usage: node scripts/dev/kit-px-tokens-shots.mjs --root <repo checkout> --out <dir> [--chromium <path>]
 * Run once per checkout (main, then the branch) into different folders, then compare the PNGs.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const argv = process.argv.slice(2);
const opt = (n) => (argv.indexOf(n) >= 0 ? argv[argv.indexOf(n) + 1] : undefined);
const ROOT = path.resolve(opt("--root") ?? path.join(import.meta.dirname, "../.."));
const outDir = path.resolve(opt("--out") ?? "kit-px-tokens-shots");
mkdirSync(outDir, { recursive: true });
const require = createRequire(path.join(ROOT, "apps/web/package.json"));
const work = mkdtempSync(path.join(tmpdir(), "kit-px-tokens-"));

const entry = `
import React from "react";
import { createRoot } from "react-dom/client";
import { Dialog } from ${JSON.stringify(path.join(ROOT, "packages/ui/src/lax/dialog.tsx"))};
import { Tabs } from ${JSON.stringify(path.join(ROOT, "packages/ui/src/lax/tab-panels.tsx"))};
import { PresetCards } from ${JSON.stringify(path.join(ROOT, "packages/ui/src/lax/preset-cards.tsx"))};
const which = new URLSearchParams(location.search).get("c");
const tabs = [
  { id: "a", label: "Live", detail: "Closes 14:30", panel: <p>Live lots</p> },
  { id: "b", label: "Upcoming", detail: "12 lots", panel: <p>Upcoming lots</p> },
  { id: "c", label: "Past", detail: "Ended 3 May", panel: <p>Past lots</p> },
];
const presets = [
  { value: "email", label: "Email", description: "One message a day.", tag: "Recommended" },
  { value: "push", label: "Push", description: "As it happens." },
  { value: "off", label: "Off", description: "Available once you bid", disabledReason: "Available once you bid" },
];
function App() {
  if (which === "dialog")
    return <Dialog open onOpenChange={() => {}} title="Rename saved search" description="Pick a name you will recognise." footer={<button type="button">Save</button>}><p>Sample content for the dialog body.</p></Dialog>;
  if (which === "tabs") return <div style={{padding:16}}><Tabs items={tabs} value="a" onValueChange={() => {}} label="Sales" /></div>;
  return <div style={{padding:16}}><PresetCards value="push" onValueChange={() => {}} options={presets} label="Alert style" /></div>;
}
createRoot(document.getElementById("root")).render(<App />);
`;
try {
  writeFileSync(path.join(work, "entry.tsx"), entry);
  const esbuild = require("esbuild");
  await esbuild.build({
    entryPoints: [path.join(work, "entry.tsx")],
    bundle: true,
    outfile: path.join(work, "bundle.js"),
    jsx: "automatic",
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
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  for (const theme of ["light", "dark"]) {
    writeFileSync(path.join(work, "index.html"), page(theme));
    for (const width of [1440, 375]) {
      const ctx = await browser.newContext({
        viewport: { width, height: 800 },
        deviceScaleFactor: 1,
        colorScheme: theme,
        reducedMotion: "reduce",
      });
      const p = await ctx.newPage();
      for (const c of ["dialog", "tabs", "preset-card"]) {
        await p.goto(`file://${path.join(work, "index.html")}?c=${c}`);
        await p.evaluate(() => document.fonts.ready);
        await p.waitForTimeout(300);
        await p.screenshot({ path: path.join(outDir, `${c}-${width}-${theme}.png`) });
      }
      await ctx.close();
    }
  }
  await browser.close();
} finally {
  rmSync(work, { recursive: true, force: true });
}
