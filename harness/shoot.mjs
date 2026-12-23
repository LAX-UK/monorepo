import { createRequire } from "node:module";
import path from "node:path";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
const ROOT = path.resolve(import.meta.dirname, "..");
const require = createRequire(path.join(ROOT, "packages/ui/package.json"));
const { chromium } = require("@playwright/test");
const H = process.argv[2];
const OUT = process.argv[3];
const SHEETS = ["quick-look", "filters", "side-sheet", "picker"];
const html = (variant, sheet, scheme, open) => `<!doctype html><html lang="en" class="${scheme === "dark" ? "dark" : ""}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="${variant}/fixture.css"></head><body class="bg-page-bg text-on-surface"><div id="root"></div><script src="h.js"></script></body></html>`;
const browser = await chromium.launch(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {});
const hashes = {};
const timings = {};
for (const variant of ["before", "after"]) {
  mkdirSync(path.join(OUT, variant), { recursive: true });
  for (const sheet of SHEETS) {
    for (const scheme of ["light", "dark"]) {
      for (const state of ["rest", "open"]) {
        writeFileSync(path.join(H, "page.html"), html(variant, sheet, scheme));
        const ctx = await browser.newContext({
          viewport: { width: 375, height: 812 },
          deviceScaleFactor: 2,
          hasTouch: true,
          isMobile: true,
          colorScheme: scheme,
          reducedMotion: "no-preference",
        });
        const page = await ctx.newPage();
        await page.goto(`file://${path.join(H, "page.html")}?sheet=${sheet}${state === "open" ? "&open=1" : ""}`);
        await page.evaluate(() => document.fonts.ready);
        if (state === "open") {
          await page.waitForSelector("[data-vaul-drawer][data-state=open]");
          await page.waitForTimeout(1200);
        } else {
          await page.waitForTimeout(400);
        }
        const file = `${sheet}__375-${scheme}__${state}.png`;
        const buf = await page.screenshot({ path: path.join(OUT, variant, file) });
        (hashes[file] ??= {})[variant] = createHash("sha256").update(buf).digest("hex");
        await ctx.close();
      }
    }
  }
  // Timing of the real sheet: click to animationend, open and close, quick look, public, light.
  writeFileSync(path.join(H, "page.html"), html(variant, "quick-look", "light"));
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.goto(`file://${path.join(H, "page.html")}?sheet=quick-look`);
  await page.waitForTimeout(300);
  const t = await page.evaluate(async () => {
    const wait = (n) => new Promise((r) => setTimeout(r, n));
    const rec = {};
    const watch = (key, t0) =>
      new Promise((resolve) => {
        const seen = {};
        const on = (e) => {
          const el = e.target;
          const kind = el.hasAttribute("data-vaul-drawer") ? "sheet" : el.hasAttribute("data-vaul-overlay") ? "scrim" : null;
          if (kind) seen[kind] = { ms: Math.round(performance.now() - t0), name: e.animationName };
        };
        document.addEventListener("animationend", on, true);
        setTimeout(() => { document.removeEventListener("animationend", on, true); resolve(seen); }, 900);
      });
    const trigger = [...document.querySelectorAll("button")].find((b) => b.textContent === "Quick look");
    let p = watch("open", performance.now());
    const t0 = performance.now();
    p = watch("open", t0);
    trigger.click();
    await wait(60);
    const cs = getComputedStyle(document.querySelector("[data-vaul-drawer]"));
    rec.openComputed = { duration: cs.animationDuration, easing: cs.animationTimingFunction, willChange: cs.willChange };
    rec.open = await p;
    await wait(200);
    const t1 = performance.now();
    const q = watch("close", t1);
    document.querySelector('[aria-label="Close"]').click();
    await wait(30);
    const closing = document.querySelector("[data-vaul-drawer]");
    if (closing) { const c = getComputedStyle(closing); rec.closeComputed = { duration: c.animationDuration, easing: c.animationTimingFunction, willChange: c.willChange }; }
    rec.close = await q;
    return rec;
  });
  timings[variant] = t;
  await ctx.close();
}
await browser.close();
const summary = Object.entries(hashes).map(([f, v]) => ({ file: f, identical: v.before === v.after }));
writeFileSync(path.join(OUT, "summary.json"), JSON.stringify({ shots: summary, timings }, null, 2));
console.log(JSON.stringify({ timings }, null, 1));
console.log(summary.map((s) => `${s.identical ? "same" : "DIFF"}  ${s.file}`).join("\n"));
