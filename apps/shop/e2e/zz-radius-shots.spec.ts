import { test } from "@playwright/test";
import { shootPage } from "../../../scripts/radius-shots/shoot";

test.setTimeout(300_000);
const origin = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3020";

test("shop home and an edition page", async ({ page }) => {
  await shootPage(page, origin, "shop-home", "/");
  await page.goto("/artworks", { waitUntil: "domcontentloaded" });
  const href = await page
    .locator('a[href^="/artworks/"]')
    .first()
    .getAttribute("href", { timeout: 30_000 });
  if (!href) throw new Error("no edition link found");
  await shootPage(page, origin, "shop-edition", href);
});
