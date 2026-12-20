#!/usr/bin/env node
/**
 * Component-level before/after shots of the on-media swaps in the lax bid pictures PR.
 *
 * Each row is one overlay that sits on a picture, drawn with the class list `main` has (before) and
 * the class list this branch has (after), over a near-black and a near-white picture, at 1x. The
 * overlays are the real class lists on small stand-ins for the real markup (same sizes, text and
 * radius), compiled with the app's own Tailwind setup and tokens (apps/web/src/app/globals.css), so
 * colours and opacities are the real ones; layout around them is simplified.
 *
 * Usage: node scripts/kit-media-swap-shots.mjs [--out <dir>] [--chromium <path>]
 */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const WEB = path.join(ROOT, "apps/web");
const require = createRequire(path.join(WEB, "package.json"));

const argv = process.argv.slice(2);
const opt = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const outDir = path.resolve(opt("--out") ?? path.join(ROOT, "docs/pr-evidence/kit-media-filters"));
mkdirSync(outDir, { recursive: true });

const PICTURES = {
  black: "background:linear-gradient(135deg,#050506,#16171a 60%,#0a0a0b)",
  white: "background:linear-gradient(135deg,#fbfbf8,#f1efe9 60%,#fdfdfb)",
};

const playIcon = (cls) =>
  `<svg class="${cls}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>`;

/** One row: label, and for each variant the overlay markup placed inside the picture tile. */
const ROWS = [
  {
    label: "Thumb pile: +N control and dots",
    before: `<div class="absolute bottom-3 left-3 flex items-center gap-2">
      <span class="inline-flex h-9 items-center rounded-full bg-white/50 px-3 font-label text-xs font-bold text-on-surface hover:bg-white/80">+4</span>
      <span class="inline-flex size-6 items-center justify-center rounded-full bg-primary"><span class="block h-2.5 w-2.5 rounded-full bg-white"></span></span>
      <span class="inline-flex size-6 items-center justify-center rounded-full bg-white/50"><span class="block h-2.5 w-2.5 rounded-full bg-on-surface"></span></span>
      <span class="inline-flex size-6 items-center justify-center rounded-full bg-white/50"><span class="block h-2.5 w-2.5 rounded-full bg-on-surface"></span></span></div>`,
    after: `<div class="absolute bottom-3 left-3 flex items-center gap-2">
      <span class="inline-flex h-9 items-center rounded-full bg-lax-on-media/50 px-3 font-label text-xs font-bold text-on-surface hover:bg-lax-on-media/80">+4</span>
      <span class="inline-flex size-6 items-center justify-center rounded-full bg-primary"><span class="block h-2.5 w-2.5 rounded-full bg-lax-on-media"></span></span>
      <span class="inline-flex size-6 items-center justify-center rounded-full bg-lax-on-media/50"><span class="block h-2.5 w-2.5 rounded-full bg-on-surface"></span></span>
      <span class="inline-flex size-6 items-center justify-center rounded-full bg-lax-on-media/50"><span class="block h-2.5 w-2.5 rounded-full bg-on-surface"></span></span></div>`,
  },
  {
    label: "Phone swipe counter",
    before: `<p class="pointer-events-none absolute bottom-4 left-4 m-0 rounded-full bg-black/60 px-3 py-1 text-lax-13 text-white">3 / 9</p>`,
    after: `<p class="pointer-events-none absolute bottom-4 left-4 m-0 rounded-full bg-lax-media-chip px-3 py-1 text-lax-13 text-lax-on-media">3 / 9</p>`,
  },
  {
    label: "Video play disc",
    before: `<div class="absolute inset-0 flex items-center justify-center"><span class="flex size-14 items-center justify-center rounded-full bg-black/55 backdrop-blur-sm">${playIcon("size-8 text-white")}</span></div>`,
    after: `<div class="absolute inset-0 flex items-center justify-center"><span class="flex size-14 items-center justify-center rounded-full bg-lax-media-chip backdrop-blur-sm">${playIcon("size-8 text-lax-on-media")}</span></div>`,
  },
  {
    label: "Auction-day gallery overflow tile",
    before: `<div class="absolute inset-0 flex flex-col items-center justify-center bg-black/55 px-3 text-center"><span class="font-headline text-2xl font-semibold text-white">+12</span><span class="mt-1 font-body text-xs font-medium text-white/90">more</span></div>`,
    after: `<div class="absolute inset-0 flex flex-col items-center justify-center bg-lax-media-scrim px-3 text-center"><span class="font-headline text-2xl font-semibold text-lax-on-media">+12</span><span class="mt-1 font-body text-xs font-medium text-lax-on-media-muted">more</span></div>`,
  },
  {
    label: "Editorial sale card (wash and caption)",
    before: `<div class="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent"></div><div class="absolute inset-x-0 bottom-0 space-y-2 p-6"><div class="text-white font-headline text-xl">Modern &amp; Contemporary</div><div class="text-white/80 text-sm">12 March, London</div></div>`,
    after: `<div class="pointer-events-none absolute inset-0 bg-gradient-to-t from-lax-media-scrim via-lax-media-scrim/25 to-transparent"></div><div class="absolute inset-x-0 bottom-0 space-y-2 p-6"><div class="text-lax-on-media font-headline text-xl">Modern &amp; Contemporary</div><div class="text-lax-on-media-muted text-sm">12 March, London</div></div>`,
  },
  {
    label: "Hero hover wash",
    before: `<div class="pointer-events-none absolute inset-0 bg-black/5"></div>`,
    after: `<div class="pointer-events-none absolute inset-0 bg-lax-media-scrim/10"></div>`,
  },
  {
    label: "Card wash, row (left) and featured (right)",
    before: `<div class="absolute inset-y-0 left-0 w-1/2 bg-black/10"></div><div class="absolute inset-y-0 right-0 w-1/2 bg-black/20"></div>`,
    after: `<div class="absolute inset-y-0 left-0 w-1/2 bg-lax-media-scrim/15"></div><div class="absolute inset-y-0 right-0 w-1/2 bg-lax-media-scrim/30"></div>`,
  },
  {
    label: "More-from card backdrop (before the picture loads)",
    before: `<div class="absolute inset-0 bg-brand-900"></div>`,
    after: `<div class="absolute inset-0 bg-lax-ink dark:bg-lax-sunken"></div>`,
    noPicture: true,
  },
];

const cell = (pic, inner, noPicture) =>
  `<div class="relative h-36 w-60 overflow-hidden rounded-sm" style="${noPicture ? "" : PICTURES[pic]}">${inner}</div>`;

const body = `
<div class="p-6" style="width:1180px">
  <div class="mb-3 grid gap-4 text-sm font-medium text-on-surface" style="grid-template-columns:200px repeat(4,240px)">
    <span></span><span>before, near-black</span><span>after, near-black</span><span>before, near-white</span><span>after, near-white</span>
  </div>
  ${ROWS.map(
    (
      r,
    ) => `<div class="mb-4 grid items-center gap-4" style="grid-template-columns:200px repeat(4,240px)">
    <span class="text-sm text-on-surface">${r.label}</span>
    ${cell("black", r.before, r.noPicture)}${cell("black", r.after, r.noPicture)}${cell("white", r.before, r.noPicture)}${cell("white", r.after, r.noPicture)}
  </div>`,
  ).join("\n")}
</div>`;

const work = mkdtempSync(path.join(tmpdir(), "kit-media-swap-"));
const htmlFile = path.join(work, "fixture.html");
const page = (theme) =>
  `<!doctype html><html lang="en" class="${theme === "dark" ? "dark" : ""}"><head><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"></head><body class="bg-page-bg text-on-surface">${body}</body></html>`;
writeFileSync(htmlFile, page("light"));

const postcss = require("postcss");
const tailwind = require("@tailwindcss/postcss");
const globals = path.join(WEB, "src/app/globals.css");
const css = `${readFileSync(globals, "utf8")}\n@source "${htmlFile}";\n`;
const result = await postcss([tailwind()]).process(css, { from: globals });
writeFileSync(path.join(work, "fixture.css"), result.css);

const { chromium } = require("playwright");
const exe = opt("--chromium") ?? process.env.LAX_SHOTS_CHROMIUM;
const browser = await chromium.launch(exe ? { executablePath: exe } : {});
for (const theme of ["light", "dark"]) {
  const file = path.join(work, `fixture-${theme}.html`);
  writeFileSync(file, page(theme));
  const ctx = await browser.newContext({
    viewport: { width: 1230, height: 800 },
    deviceScaleFactor: 1,
    colorScheme: theme,
  });
  const p = await ctx.newPage();
  await p.goto(`file://${file}`);
  await p.evaluate(() => document.fonts.ready);
  const out = path.join(outDir, `component-media-swaps-1x-${theme}.png`);
  await p.screenshot({ path: out, fullPage: true });
  console.log(out);
  await ctx.close();
}
await browser.close();
