import {
  dismissStaffPaletteIfOpen,
  e2eEnabled,
  e2eSkipReason,
  expectNoSeriousAxeViolationsInMain,
  gotoAdminPath,
} from "./helpers/auth";
import { expect, test } from "./helpers/auth.fixture";

test.describe("cataloguer home @roles", () => {
  test.setTimeout(90_000);
  test.skip(!e2eEnabled, e2eSkipReason);

  test("shows Home with the cataloguer's queues and a way to submissions", async ({ page }) => {
    await gotoAdminPath(page, "/admin");
    await dismissStaffPaletteIfOpen(page);
    await expect(
      page.getByRole("heading", {
        name: /^(Home|Good (morning|afternoon|evening), .+)$/,
        level: 1,
      }),
    ).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole("region", { name: "Needs you", exact: true })).toBeVisible();
    await expect(
      page
        .locator("#main-content")
        .getByRole("link", { name: /submissions/i })
        .first(),
    ).toBeVisible();
    await expectNoSeriousAxeViolationsInMain(page);
  });
});
