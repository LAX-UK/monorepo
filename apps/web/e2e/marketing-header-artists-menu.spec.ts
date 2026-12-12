import { expect, test } from "@playwright/test";

const enabled = process.env.PLAYWRIGHT_E2E === "1";
const skipReason = "Set PLAYWRIGHT_E2E=1, PLAYWRIGHT_BASE_URL, and start apps/web (pnpm dev).";

test.describe("header Artists menu @smoke", () => {
  test.beforeEach(() => {
    test.skip(!enabled, skipReason);
  });

  test("opens with the browse links and, when artists are chosen, their picture tiles", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    const trigger = page.getByRole("button", { name: "Artists", exact: true });
    await trigger.click();

    const panel = page.locator(".header-megamenu");
    await expect(panel).toBeVisible();
    await expect(panel.getByRole("link", { name: "Browse all artists" })).toBeVisible();

    const heading = panel.getByRole("heading", { name: "Featured artists" });
    if ((await heading.count()) === 0) {
      // No artist to show on this seed: the plain list is the menu, and there are no tiles to check.
      test.info().annotations.push({ type: "note", description: "no artist tiles on this seed" });
      return;
    }

    const tiles = panel.getByRole("list", { name: "Featured artists" }).getByRole("link");
    await expect(tiles.first()).toBeVisible();
    // Every tile is one link named by the artist, and part of the menu's keyboard order.
    for (const tile of await tiles.all()) {
      await expect(tile).toHaveAttribute("data-megamenu-link", "");
      await expect(tile).toHaveAccessibleName(/\S/);
    }
  });

  test("Escape closes the panel and returns focus to the trigger", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    const trigger = page.getByRole("button", { name: "Artists", exact: true });
    await trigger.focus();
    await page.keyboard.press("ArrowDown");
    const panel = page.locator(".header-megamenu");
    await expect(panel).toHaveAttribute("data-open", "true");
    await page.keyboard.press("Escape");
    // The panel stays in the page, shut and inert, so its state is the attribute.
    await expect(panel).toHaveAttribute("data-open", "false");
    await expect(trigger).toBeFocused();
  });
});
