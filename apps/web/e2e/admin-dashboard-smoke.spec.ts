import {
  dismissStaffPaletteIfOpen,
  e2eEnabled,
  e2eSkipReason,
  expectNoSeriousAxeViolationsInMain,
  gotoAdminPath,
} from "./helpers/auth";
import { expect, test } from "./helpers/auth.fixture";

test.describe("admin dashboard home @smoke", () => {
  test.skip(!e2eEnabled, e2eSkipReason);

  test("opens work inbox from home dashboard", async ({ page }) => {
    await gotoAdminPath(page, "/admin");
    await dismissStaffPaletteIfOpen(page);
    await expect(page.getByRole("heading", { name: /good day/i })).toBeVisible();
    const inboxHeading = page.getByRole("heading", { name: /^your work$/i });
    await expect(inboxHeading).toBeVisible();
    await expectNoSeriousAxeViolationsInMain(page);
    const firstInboxLink = page
      .getByRole("table", { name: /^your work$/i })
      .getByRole("link")
      .first();
    if (await firstInboxLink.isVisible()) {
      await firstInboxLink.click();
      await expect(page).not.toHaveURL(/\/admin$/);
    }
  });

  test("opens Works with the same work inbox", async ({ page }) => {
    await gotoAdminPath(page, "/admin/works");
    await dismissStaffPaletteIfOpen(page);
    await expect(page.getByRole("heading", { name: /^works$/i, level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", { name: /^your work$/i })).toBeVisible();
    await expectNoSeriousAxeViolationsInMain(page);
  });
});
