import { expectNoFailedBlocks, openHome } from "./helpers/admin-home";
import {
  dismissStaffPaletteIfOpen,
  e2eEnabled,
  e2eSkipReason,
  gotoAdminPath,
} from "./helpers/auth";
import { expect, test } from "./helpers/auth.fixture";

test.describe("admin home @smoke", () => {
  test.skip(!e2eEnabled, e2eSkipReason);
  // A dev server compiles each page on first use.
  test.setTimeout(120_000);

  test("opens Home with its header, performance band and work sections", async ({ page }) => {
    await openHome(page, { name: "1440", width: 1440, height: 900 }, "light");
    await expect(page.getByRole("region", { name: "Performance", exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Needs you", exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Sales", exact: true })).toBeVisible();
    // Customise belongs to Works, not Home.
    await expect(page.getByRole("button", { name: /customise/i })).toHaveCount(0);
    await expectNoFailedBlocks(page);
  });

  test("changes the period in the URL without leaving Home", async ({ page }) => {
    await openHome(page, { name: "1440", width: 1440, height: 900 }, "light");
    const switcher = page.getByRole("navigation", { name: "Period" });
    // A click that lands before the page has hydrated does nothing: retry it.
    await expect(async () => {
      await switcher.getByRole("link", { name: "7 days" }).click();
      await expect(page).toHaveURL(/\/admin\?.*period=7d/, { timeout: 3_000 });
    }).toPass({ timeout: 20_000 });
    await expect(switcher.getByRole("link", { name: "7 days" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("sends old work links to Works with the query kept", async ({ page }) => {
    await gotoAdminPath(page, "/admin?assignment=mine");
    await dismissStaffPaletteIfOpen(page);
    await expect(page).toHaveURL(/\/admin\/works\?assignment=mine/);
  });

  test("opens Works with the same work inbox", async ({ page }) => {
    await gotoAdminPath(page, "/admin/works");
    await dismissStaffPaletteIfOpen(page);
    await expect(page.getByRole("heading", { name: /^works$/i, level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", { name: /^your work$/i })).toBeVisible();
  });
});
