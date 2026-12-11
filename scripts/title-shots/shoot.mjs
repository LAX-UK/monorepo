// Temporary review screenshots. Usage: node shoot.mjs <art|bid> <baseUrl> <outDir> <app dir>
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const [mode, base, out, appDir] = process.argv.slice(2);
const require = createRequire(path.resolve(appDir, "package.json"));
const { chromium } = require("@playwright/test");
mkdirSync(out, { recursive: true });

const VIEWPORTS = { 1440: { width: 1440, height: 900 }, 375: { width: 375, height: 812 } };
const SCHEMES = ["light", "dark"];

// Bid's display tokens before this change, injected unlayered so they win over the shared ones.
const OLD_BID_TOKENS =
  ":root{--text-display-lg:clamp(2.25rem,4vw + 1rem,3.75rem);--text-display-md:clamp(1.75rem,2vw + 1rem,2.5rem);--text-title-section:2.5rem}";

const browser = await chromium.launch();

async function shoot(name, url, { vp, scheme, full = false, css, clip, focus }) {
  const ctx = await browser.newContext({
    viewport: VIEWPORTS[vp],
    colorScheme: scheme,
    reducedMotion: "reduce",
  });
  const page = await ctx.newPage();
  await page.addInitScript((s) => {
    try {
      localStorage.setItem("theme", s);
      localStorage.setItem("lax-theme", s);
    } catch {}
  }, scheme);
  const response = await page.goto(`${base}${url}`, { waitUntil: "load" });
  if (!response || response.status() >= 400)
    throw new Error(`${url} answered ${response?.status()}`);
  if (scheme === "dark") {
    await page.evaluate(() => {
      document.documentElement.classList.add("dark");
      document.documentElement.style.colorScheme = "dark";
    });
  }
  if (css) await page.addStyleTag({ content: css });
  await page.waitForTimeout(1500);
  if (focus) {
    await page.keyboard.press("Shift");
    await page.locator(focus).first().focus();
    await page.locator(focus).first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
  }
  await page.screenshot({
    path: path.join(out, `${name}-${vp}-${scheme}.png`),
    fullPage: full,
    ...(clip ? { clip } : {}),
  });
  await ctx.close();
}

if (mode === "art") {
  for (const vp of Object.keys(VIEWPORTS)) {
    for (const scheme of SCHEMES) {
      await shoot("paintings-old", "/dev/title-old", { vp, scheme });
      await shoot("paintings-new", "/dev/title-new", { vp, scheme });
      await shoot("looks", "/dev/title-looks", { vp, scheme, full: true });
      await shoot("focus", "/dev/title-looks", { vp, scheme, focus: "#focus-me" });
    }
  }
} else {
  const pages = {
    home: "/",
    sales: "/sales",
    results: "/results",
    artists: "/artists",
    buy: "/buy",
    sell: "/sell",
  };
  for (const vp of Object.keys(VIEWPORTS)) {
    for (const scheme of SCHEMES) {
      await shoot("looks", "/title-looks-demo", { vp, scheme, full: true });
      await shoot("focus", "/title-looks-demo", { vp, scheme, focus: "#focus-me" });
    }
    for (const [name, url] of Object.entries(pages)) {
      await shoot(`bid-${name}-after`, url, { vp, scheme: "light", full: true });
      await shoot(`bid-${name}-before`, url, {
        vp,
        scheme: "light",
        full: true,
        css: OLD_BID_TOKENS,
      });
    }
  }
}
await browser.close();
