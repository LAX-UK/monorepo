import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const out = resolve(dirname(fileURLToPath(import.meta.url)), "out");
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
for (const theme of ["light", "dark"]) {
  for (const width of [1440, 1280, 1024, 375]) {
    const ctx = await browser.newContext({
      viewport: { width, height: 900 },
      colorScheme: theme,
    });
    await ctx.addInitScript((t) => {
      try {
        localStorage.setItem("theme", t);
      } catch {}
    }, theme);
    const page = await ctx.newPage();
    page.on("pageerror", (e) => console.log("pageerror", e.message));
    await page.goto("http://localhost:3000/dev/kit", { waitUntil: "networkidle", timeout: 120000 });
    await page.evaluate((t) => {
      document.documentElement.classList.toggle("dark", t === "dark");
      document.documentElement.style.colorScheme = t;
    }, theme);
    await page.waitForTimeout(1500);
    const section = page.locator("#artist-menu-title").locator("xpath=ancestor::section[1]");
    await section.scrollIntoViewIfNeeded();
    await page.waitForTimeout(800);
    await section.screenshot({ path: resolve(out, `artist-menu-${theme}-${width}.png`) });
    await ctx.close();
  }
}
await browser.close();
console.log("done");
