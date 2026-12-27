#!/usr/bin/env node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
/**
 * Before/after proof that status messages never move the content around them in the Bid admin
 * enquiry reply composer. Draws the real `ReplyComposer` (bundled with esbuild, styled by the web
 * app's Tailwind setup and tokens) with sample data in three scenes: empty, "Draft saved", and a
 * colleague writing, at 1440 and 375, light and dark. For each width it measures the top of the
 * text box and of the "To" block in every scene and prints the offset from the empty scene (must be 0).
 *
 * Usage: node scripts/dev/enquiry-reply-no-jump-shots.mjs --label before|after [--out <dir>] [--chromium <path>]
 */
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const argv = process.argv.slice(2);
const opt = (n) => (argv.indexOf(n) >= 0 ? argv[argv.indexOf(n) + 1] : undefined);
const ROOT = path.resolve(import.meta.dirname, "../..");
const label = opt("--label") ?? "after";
const measured = [];
const outDir = path.resolve(
  opt("--out") ?? path.join(ROOT, "docs/design/screenshots/enquiry-reply-no-jump"),
);
mkdirSync(outDir, { recursive: true });
const require = createRequire(path.join(ROOT, "apps/web/package.json"));
const work = mkdtempSync(path.join(tmpdir(), "enquiry-replies-"));

const entry = `
import React, { useRef } from "react";
import { createRoot } from "react-dom/client";
import { ReplyComposer } from ${JSON.stringify(path.join(ROOT, "apps/web/src/components/admin/enquiries/reply-composer.tsx"))};
const state = new URLSearchParams(location.search).get("s");
const base = { text: "", phase: "editing", sendingFrom: null, messageId: null, failure: null, conflict: null, queuedMessageId: null };
const typed = "Thank you for getting in touch. The print is still available and can be framed before it ships.";
const scenes = {
  empty: { send: base, draft: "idle", presence: null },
  saved: { send: base, draft: "saved", presence: null },
  writing: { send: base, draft: "idle", presence: "Priya is writing a reply · saved 2 minutes ago" },
};
const preview = { greeting: "Hello Sam,", body: [], signature: ["Priya", "Client team, lax bid"], quote: null };
function App() {
  const ref = useRef(null);
  const s = scenes[state];
  return (
    <main style={{ maxWidth: 720, padding: 16 }}>
      <ReplyComposer
        textareaRef={ref}
        firstName="Sam"
        address="sam@example.com"
        subject="Re: Framing question"
        state={s.send}
        preview={preview}
        draftStatus={s.draft}
        draftRefused={false}
        presence={s.presence}
        blockedReason={null}
        onTextChange={() => {}}
        onRequestSend={() => {}}
        onTryAgain={() => {}}
      />
    </main>
  );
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
    tsconfig: path.join(ROOT, "apps/web/tsconfig.json"),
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
  for (const theme of ["light", "dark"]) {
    writeFileSync(path.join(work, "index.html"), page(theme));
    for (const width of [1440, 375]) {
      const ctx = await browser.newContext({
        viewport: { width, height: width === 375 ? 620 : 420 },
        deviceScaleFactor: 1,
        colorScheme: theme,
        reducedMotion: "reduce",
      });
      const p = await ctx.newPage();
      const tops = {};
      for (const s of ["empty", "saved", "writing"]) {
        await p.goto(`${origin}/index.html?s=${s}`);
        await p.waitForLoadState("networkidle");
        await p.evaluate(() => document.fonts.ready);
        await p.waitForTimeout(300);
        tops[s] = await p.evaluate(() => ({
          box: document.querySelector("textarea").getBoundingClientRect().top,
          to: document.querySelector("dl").getBoundingClientRect().top,
        }));
        await p.screenshot({ path: path.join(outDir, `${s}-${label}-${width}-${theme}.png`) });
      }
      for (const s of ["saved", "writing"]) {
        measured.push(
          `${label} ${width} ${theme} ${s}: text box offset ${tops[s].box - tops.empty.box}px, To block offset ${tops[s].to - tops.empty.to}px`,
        );
      }
      await ctx.close();
    }
  }
  await browser.close();
  server.close();
  console.log(measured.join("\n"));
  writeFileSync(path.join(outDir, `offsets-${label}.txt`), `${measured.join("\n")}\n`);
} finally {
  if (!process.env.KEEP) rmSync(work, { recursive: true, force: true });
}
