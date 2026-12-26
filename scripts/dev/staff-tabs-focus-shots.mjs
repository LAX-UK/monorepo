#!/usr/bin/env node
/**
 * Screenshots of two staff-kit changes, drawn with the real components and the app's own tokens:
 *
 *  - view tabs: a zero count is muted, other counts and the attention tone are unchanged;
 *  - shell: after a route change, focus moves from the sidebar link to the page, so the
 *    sidebar's focus ring is gone.
 *
 * Usage: node scripts/dev/staff-tabs-focus-shots.mjs --out <dir> [--chromium <path>]
 * Needs `pnpm turbo run build --filter=@auction/staff-ui^...` first.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../..");
const WEB = path.join(ROOT, "apps/web");
const require = createRequire(path.join(WEB, "package.json"));
const argv = process.argv.slice(2);
const opt = (n) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : undefined);
const outDir = path.resolve(opt("--out") ?? "shots");
mkdirSync(outDir, { recursive: true });
const work = mkdtempSync(path.join(tmpdir(), "staff-shots-"));

const entry = `
import * as React from "react";
import { createRoot } from "react-dom/client";
import { StaffShell } from "@auction/staff-ui";
import { OverflowTabs, PlainLink } from "@auction/ui/lax";
import { LayoutDashboard, Gavel, Users } from "lucide-react";

const product = { id: "bid-admin", name: "Bid admin", markName: "Admin", mark: "lax", description: "Auctions", href: "/" };
const tabs = [
  { id: "all", label: "All", href: "#all", count: 16 },
  { id: "drafts", label: "Drafts", href: "#drafts", count: 2 },
  { id: "upcoming", label: "Upcoming", href: "#upcoming", count: 0 },
  { id: "live", label: "Live", href: "#live", count: 0 },
  { id: "ended", label: "Ended", href: "#ended", count: 7 },
  { id: "setup", label: "Needs setup", href: "#setup", count: 1, countTone: "attention" },
];
const mode = new URLSearchParams(location.search).get("mode");
function App() {
  const [path, setPath] = React.useState("/overview");
  window.__go = setPath;
  if (mode === "tabs") {
    return <div style={{ padding: 24, maxWidth: 720 }} className="bg-staff-surface">
      <OverflowTabs tabs={tabs} currentId="all" Link={PlainLink} label="Views" /></div>;
  }
  return (
    <StaffShell product={product} products={[product]}
      navGroups={[{ id: "g", items: [
        { href: "/overview", label: "Overview", icon: LayoutDashboard },
        { href: "/sales", label: "Sales", icon: Gavel },
        { href: "/clients", label: "Clients", icon: Users } ] }]}
      pathname={path} Link={PlainLink} navigate={setPath} account={<span>Account</span>}>
      <h1 className="text-staff-lg font-semibold">{path === "/sales" ? "Sales" : "Overview"}</h1>
    </StaffShell>
  );
}
createRoot(document.getElementById("root")).render(<App />);
`;
try {
  writeFileSync(path.join(WEB, ".shots-entry.tsx"), entry);
  const esbuild = require("esbuild");
  await esbuild.build({
    entryPoints: [path.join(WEB, ".shots-entry.tsx")],
    bundle: true,
    outfile: path.join(work, "app.js"),
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    absWorkingDir: WEB,
    logLevel: "error",
    banner: { js: "window.process = window.process || { env: {} };" },
    loader: { ".woff2": "dataurl" },
  });
  const postcss = require("postcss");
  const tailwind = require("@tailwindcss/postcss");
  const globals = path.join(WEB, "src/app/globals.css");
  const css = `${readFileSync(globals, "utf8")}\n@source "${path.join(WEB, ".shots-entry.tsx")}";\n`;
  const out = await postcss([tailwind()]).process(css, { from: globals });
  writeFileSync(path.join(work, "app.css"), out.css);
  const page = (theme) =>
    `<!doctype html><html class="${theme === "dark" ? "dark" : ""}" data-theme="${theme}"><head><meta charset="utf-8"><link rel="stylesheet" href="app.css"></head><body><div id="root"></div><script src="app.js"></script></body></html>`;
  writeFileSync(path.join(work, "index.html"), page("light"));
  writeFileSync(path.join(work, "index-dark.html"), page("dark"));

  const { chromium } = require("playwright");
  const exe = opt("--chromium") ?? process.env.LAX_SHOTS_CHROMIUM;
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  for (const theme of ["light", "dark"]) {
    const file = theme === "dark" ? "index-dark.html" : "index.html";
    for (const [name, width, height] of [
      ["1440", 1440, 500],
      ["375", 375, 667],
    ]) {
      const ctx = await browser.newContext({
        viewport: { width, height },
        deviceScaleFactor: 1,
        colorScheme: theme,
      });
      const p = await ctx.newPage();
      p.on("pageerror", (e) => console.error("page error:", e.message));
      await p.goto(`file://${path.join(work, file)}?mode=tabs`);
      await p.evaluate(() => document.fonts.ready);
      await p.screenshot({
        path: path.join(outDir, `tabs-zero-count-${name}-${theme}.png`),
        clip: { x: 0, y: 0, width, height: 120 },
      });
      if (width === 1440) {
        await p.goto(`file://${path.join(work, file)}?mode=shell`);
        await p.keyboard.press("Tab");
        await p.keyboard.press("Tab");
        await p.keyboard.press("Tab");
        await p.evaluate(() => {
          document.querySelector("a[href='/sales']")?.focus();
        });
        await p.screenshot({
          path: path.join(outDir, `shell-focus-before-route-${theme}.png`),
          clip: { x: 0, y: 0, width: 900, height: 320 },
        });
        await p.evaluate(() => window.__go("/sales"));
        await p.waitForTimeout(150);
        await p.screenshot({
          path: path.join(outDir, `shell-focus-after-route-${theme}.png`),
          clip: { x: 0, y: 0, width: 900, height: 320 },
        });
        const active = await p.evaluate(
          () => document.activeElement?.id || document.activeElement?.tagName,
        );
        console.log(theme, "active element after route:", active);
      }
      await ctx.close();
    }
  }
  await browser.close();
} finally {
  rmSync(path.join(WEB, ".shots-entry.tsx"), { force: true });
  rmSync(work, { recursive: true, force: true });
}
