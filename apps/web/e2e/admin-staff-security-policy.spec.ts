import { expect } from "@playwright/test";
import {
  dismissStaffPaletteIfOpen,
  e2eEnabled,
  e2eSkipReason,
  flushAuthRateLimits,
  gotoAdminPath,
  staffLogin,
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

// `@staff-policy` keeps these out of the shared run: while the policy is on, any other password
// sign-in of an unenrolled staff account would be sent to set-up. They run in a step of their own
// (`test:e2e:staff-policy`), one at a time.
test.describe("staff two-step policy switch @roles @staff-policy", () => {
  test.skip(!e2eEnabled, e2eSkipReason);

  test.describe("administrator @roles", () => {
    // Changing the policy is a step-up action, which needs a sign-in less than 15 minutes old, and
    // the saved sessions are minted once before the whole run. So sign in again here.
    test.use({ storageState: { cookies: [], origins: [] } });

    test("shows the policy, confirms before changing it and restores it", async ({ page }) => {
      test.setTimeout(120_000);
      flushAuthRateLimits();
      await staffLogin(page);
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

        await test.step("the audit trail records the change, newest first", async () => {
          await gotoAdminPath(page, "/admin/audit");
          const newest = page.getByRole("row").nth(1);
          await expect(newest).toContainText("Two-step verification policy changed");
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
      // Wait for the page to decide, so the absence below is a refusal and not a loading state.
      await expect(page).toHaveURL(/\/admin\/no-access/);
      await expect(
        page.getByRole("heading", { name: /you don.t have access to security/i }),
      ).toBeVisible();
      await expect(
        page.getByRole("switch", { name: /require two-step verification for all staff/i }),
      ).toHaveCount(0);
    });
  });
});
