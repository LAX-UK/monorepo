import { chromium } from "@playwright/test";

const out = process.argv[2] ?? "shots";
const BASE = "http://localhost:3000";
const browser = await chromium.launch();

async function openMenu(page, phone) {
  if (phone) {
    await page.getByRole("button", { name: /menu/i }).first().click();
    await page
      .getByRole("button", { name: "Artists" })
      .first()
      .click()
      .catch(() => {});
  } else {
    await page.getByRole("button", { name: "Artists", exact: true }).click();
    await page.locator(".header-megamenu").waitFor({ timeout: 15000 });
  }
  await page.waitForTimeout(3000);
}

for (const [label, width, scheme, broken] of [
  ["good-1440-light", 1440, "light", false],
  ["good-1440-dark", 1440, "dark", false],
  ["good-375-dark", 375, "dark", false],
  ["broken-1440-light", 1440, "light", true],
]) {
  const ctx = await browser.newContext({
    viewport: { width, height: width === 375 ? 812 : 900 },
    colorScheme: scheme,
    deviceScaleFactor: 2,
  });
  const page = await ctx.newPage();
  if (broken)
    await page.route("**/_next/image**", (route) => route.fulfill({ status: 404, body: "" }));
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  await openMenu(page, width === 375);
  const info = await page.evaluate(() =>
    [...document.querySelectorAll("img")]
      .filter((i) => (i.getAttribute("src") ?? "").includes("_next/image"))
      .filter((i) => i.closest(".header-megamenu, [role=dialog]"))
      .map((i) => ({
        src: i.getAttribute("src")?.slice(0, 80),
        w: i.naturalWidth,
        done: i.complete,
      })),
  );
  console.log(label, JSON.stringify(info));
  await page.screenshot({ path: `${out}/${label}.png`, fullPage: false });
  await ctx.close();
}
await browser.close();
