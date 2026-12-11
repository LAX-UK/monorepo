import { chromium } from "@playwright/test";

const BASE = process.env.SHOT_ORIGIN ?? "http://localhost:3000";
const out = process.argv[2] ?? "shots";
const mode = process.argv[3] ?? "tiles";
const browser = await chromium.launch();

async function open(width, height, scheme, phone) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    colorScheme: scheme,
    hasTouch: phone,
    isMobile: phone,
    deviceScaleFactor: 2,
  });
  const page = await ctx.newPage();
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  return { ctx, page };
}

async function settlePictures(page) {
  await page
    .waitForFunction(
      () => [...document.querySelectorAll(".header-megamenu img")].every((i) => i.complete),
      null,
      { timeout: 15000 },
    )
    .catch(() => {});
  await page.waitForTimeout(900);
}

async function desktop(width, scheme) {
  const { ctx, page } = await open(width, 900, scheme, false);
  await page.getByRole("button", { name: "Artists", exact: true }).click();
  await page.locator(".header-megamenu").waitFor({ timeout: 15000 });
  await settlePictures(page);
  await page.screenshot({
    path: `${out}/${mode}-${width}-${scheme}.png`,
    clip: { x: 0, y: 0, width, height: 560 },
  });
  if (mode === "tiles" && width === 1440 && scheme === "light") {
    const info = await page.evaluate(() => ({
      links: [...document.querySelectorAll(".header-megamenu a[data-megamenu-link]")].map((a) =>
        a.textContent?.trim(),
      ),
    }));
    console.log(JSON.stringify(info));
    // Down through the links until a tile has focus, as a keyboard user would.
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Artists", exact: true }).focus();
    await page.keyboard.press("ArrowDown");
    for (let i = 0; i < 20; i += 1) {
      const onTile = await page.evaluate(
        () => !!document.activeElement?.closest('[data-testid="marketing-artist-card"]'),
      );
      if (onTile) break;
      await page.keyboard.press("ArrowDown");
    }
    await page.waitForTimeout(500);
    await page.screenshot({
      path: `${out}/${mode}-1440-light-focus.png`,
      clip: { x: 0, y: 0, width, height: 560 },
    });
  }
  await ctx.close();
}

async function phone(scheme) {
  const { ctx, page } = await open(375, 812, scheme, true);
  await page.getByRole("button", { name: "Open menu" }).click();
  const drawer = page.getByRole("dialog");
  await drawer.waitFor({ timeout: 15000 });
  await drawer.getByRole("button", { name: "Artists", exact: true }).click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/${mode}-375-${scheme}-drawer.png` });
  await ctx.close();
}

for (const scheme of ["light", "dark"]) {
  for (const width of [1440, 1280, 1024]) await desktop(width, scheme);
  await phone(scheme);
}
await browser.close();
