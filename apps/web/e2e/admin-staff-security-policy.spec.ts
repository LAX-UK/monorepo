import { expect } from "@playwright/test";
import {
  dismissStaffPaletteIfOpen,
  e2eEnabled,
  e2eSkipReason,
  gotoAdminPath,
} from "./helpers/auth";
import { roleAuthState } from "./helpers/auth-state";
import { test } from "./helpers/auth.fixture";

/**
 * A-18: the staff two-step policy switch in Bid admin. A platform administrator can read it and
 * change it (the switch asks for a confirmation first, and the audit trail records who changed
 * it); staff without the platform role cannot open the page at all.
 *
 * The policy is shared by every spec in the run, so the administrator test always puts it back
 * as it found it.
 */

const SECURITY_PATH = "/admin/settings/security";

test.describe("staff two-step policy switch @roles", () => {
  test.skip(!e2eEnabled, e2eSkipReason);

  test.describe("administrator @roles", () => {
    test.use({ storageState: roleAuthState.staff });

    test("shows the policy, confirms before changing it and restores it", async ({ page }) => {
      test.setTimeout(120_000);
      await gotoAdminPath(page, SECURITY_PATH);
      await dismissStaffPaletteIfOpen(page);
      await expect(page.getByRole("heading", { name: "Security", exact: true })).toBeVisible();

      const policySwitch = page.getByRole("switch", {
        name: /require two-step verification for all staff/i,
      });
      await expect(policySwitch).toBeVisible();
      const wasRequired = (await policySwitch.getAttribute("aria-checked")) === "true";
      const policyBadge = page.getByText(wasRequired ? "Required" : "Optional", { exact: true });
      await expect(policyBadge.first()).toBeVisible();

      try {
        await test.step("flipping the switch asks to confirm and cancelling changes nothing", async () => {
          await policySwitch.click();
          const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
          await expect(dialog.first()).toBeVisible();
          await dialog
            .first()
            .getByRole("button", { name: /cancel/i })
            .click();
          await expect(policySwitch).toHaveAttribute("aria-checked", String(wasRequired));
        });

        await test.step("confirming changes the policy", async () => {
          await policySwitch.click();
          const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
          await dialog
            .first()
            .getByRole("button", { name: wasRequired ? /make it optional/i : /require it/i })
            .click();
          await expect(
            page.getByText(
              wasRequired
                ? "Two-step verification is now optional"
                : "Two-step verification is now required",
            ),
          ).toBeVisible({ timeout: 20_000 });
          await expect(policySwitch).toHaveAttribute("aria-checked", String(!wasRequired));
        });
      } finally {
        // Put the policy back whatever happened above, so later sign-ins in the run are unaffected.
        await gotoAdminPath(page, SECURITY_PATH);
        const current = page.getByRole("switch", {
          name: /require two-step verification for all staff/i,
        });
        const isRequired = (await current.getAttribute("aria-checked")) === "true";
        if (isRequired !== wasRequired) {
          await current.click();
          const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
          await dialog
            .first()
            .getByRole("button", { name: wasRequired ? /require it/i : /make it optional/i })
            .click();
          await expect(current).toHaveAttribute("aria-checked", String(wasRequired), {
            timeout: 20_000,
          });
        }
      }
    });
  });

  test.describe("read-only staff @roles", () => {
    test.use({ storageState: roleAuthState.readonlyStaff });

    test("cannot open the policy page", async ({ page }) => {
      await gotoAdminPath(page, SECURITY_PATH);
      await expect(
        page.getByRole("switch", { name: /require two-step verification for all staff/i }),
      ).toHaveCount(0);
    });
  });
});
