import { chromium } from "@playwright/test";

const out = process.argv[2] ?? "shots";
const BASE = "http://localhost:3000";
const browser = await chromium.launch();

for (const scheme of ["light", "dark"]) {
  for (const [mode, broken] of [
    ["good", false],
    ["broken", true],
  ]) {
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      colorScheme: scheme,
      deviceScaleFactor: 2,
    });
    const page = await ctx.newPage();
    if (broken)
      await page.route("**/_next/image**", (route) => route.fulfill({ status: 404, body: "" }));
    await page.goto(BASE, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2500);
    await page.getByRole("button", { name: "Artists", exact: true }).click();
    await page.locator(".header-megamenu").waitFor({ timeout: 15000 });
    await page.waitForTimeout(2500);
    const info = await page.evaluate(() =>
      [...document.querySelectorAll(".header-megamenu object")].map((o) => o.getAttribute("data")),
    );
    console.log(mode, scheme, JSON.stringify(info));
    await page.screenshot({
      path: `${out}/${mode}-1440-${scheme}.png`,
      clip: { x: 0, y: 0, width: 1440, height: 560 },
    });
    await ctx.close();
  }
}
await browser.close();
