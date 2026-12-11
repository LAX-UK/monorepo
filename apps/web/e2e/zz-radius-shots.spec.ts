import { type Page, test } from "@playwright/test";
import { shootElement, shootPage } from "../../../scripts/radius-shots/shoot";
import { roleAuthState } from "./helpers/auth-state";

test.setTimeout(300_000);
const origin = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";

async function firstLotPath(page: Page): Promise<string | null> {
  for (const from of ["/", "/sales"]) {
    await page.goto(from, { waitUntil: "domcontentloaded" });
    const href = await page
      .locator('a[href^="/lot/"]')
      .first()
      .getAttribute("href", { timeout: 15_000 })
      .catch(() => null);
    if (href) return href;
  }
  return null;
}

test.describe("public", () => {
  test("home and a lot page", async ({ page }) => {
    await shootPage(page, origin, "bid-home", "/");
    const lot = await firstLotPath(page);
    if (!lot) throw new Error("no lot link found");
    await shootPage(page, origin, "bid-lot", lot);
  });
});

test.describe("cards", () => {
  test("lot card and sale card", async ({ page }) => {
    await shootElement(page, origin, "bid-lot-card", "/", '[data-testid="lot-card"]');
    await shootElement(page, origin, "bid-sale-card", "/sales", 'main a[href^="/sales/"]');
  });

  // Keyboard focus on a control drawn over a photo, on the first lot page.
  test("focused control over an image", async ({ page }) => {
    const lot = await firstLotPath(page);
    if (!lot) throw new Error("no lot link found");
    const overlay = "[data-overlay-tone]:is(button, a)";
    await shootElement(
      page,
      origin,
      "bid-image-control-focus",
      lot,
      "xpath=(//*[@data-overlay-tone and (self::button or self::a)])[1]/..",
      async (p) => {
        await p.keyboard.press("Tab");
        await p.locator(overlay).first().focus();
      },
    );
  });
});

test.describe("client workspace", () => {
  test.use({ storageState: roleAuthState.client });
  test("workspace home", async ({ page }) => {
    await shootPage(page, origin, "bid-workspace", "/home");
  });
});

test.describe("bid admin", () => {
  test.use({ storageState: roleAuthState.staff });
  test("lots list", async ({ page }) => {
    await shootPage(page, origin, "bid-admin-lots", "/admin/lots");
  });
});
