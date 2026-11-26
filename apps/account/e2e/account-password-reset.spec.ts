import { expect, test } from "@playwright/test";
import { signedOutState } from "./helpers/account-auth-state";
import { accountE2eEnabled, signInAccount } from "./helpers/account-e2e";
import { linkOf, noEmailQueued, queuedEmail } from "./helpers/email-outbox";
import { flushAuthRateLimits } from "./helpers/flush-auth-rate-limits";
import {
  THROWAWAY_NEW_PASSWORD,
  type ThrowawayPerson,
  createThrowawayPerson,
  removeQueuedEmails,
  removeThrowawayPerson,
  throwawaySkipReason,
} from "./helpers/throwaway-person";

/**
 * Plan I-09: "Forgot password?" on the hosted sign-in sends a reset link, the link sets a new
 * password, the old one stops working and the new one signs in. The same request for an address
 * with no account answers the same and sends nothing. Emails are read from the stack's own email
 * queue, never from a real inbox.
 */

const UNKNOWN_ADDRESS = "e2e-nobody-resets@example.test";
const RECOVERY_ANSWER = "If an account exists for that email, instructions were sent.";

test.describe("Password reset @journey", () => {
  test.skip(!accountE2eEnabled || throwawaySkipReason !== null, throwawaySkipReason ?? "");
  test.use({ storageState: signedOutState });
  test.beforeEach(() => flushAuthRateLimits());

  let person: ThrowawayPerson;
  test.beforeEach(async () => {
    person = await createThrowawayPerson("reset");
  });
  test.afterEach(async () => {
    await removeQueuedEmails(person.email, UNKNOWN_ADDRESS);
    await removeThrowawayPerson(person);
  });

  test("a reset link sets a new password; an unknown address gets the same answer and no email (I-09)", async ({
    page,
  }) => {
    test.setTimeout(150_000);

    async function askForResetLink(address: string): Promise<void> {
      await page.goto("/api/auth/login?returnTo=%2Faccount", { waitUntil: "domcontentloaded" });
      await page.locator('#email, input[name="email"], input[type="email"]').first().fill(address);
      await page.getByRole("button", { name: /^continue$/i }).click();
      await page.getByRole("link", { name: "Forgot password?" }).click();
      await expect(page.getByRole("heading", { name: "Reset password" })).toBeVisible();
      const email = page.getByLabel("Email address");
      if (!(await email.inputValue())) await email.fill(address);
      await page.getByRole("button", { name: "Send reset link" }).click();
      await expect(page.getByText(RECOVERY_ANSWER)).toBeVisible({ timeout: 30_000 });
    }

    await test.step("an address with no account gets the same answer and no email", async () => {
      const before = new Date();
      await askForResetLink(UNKNOWN_ADDRESS);
      expect(await noEmailQueued(UNKNOWN_ADDRESS, "reset-password", before)).toBe(true);
    });

    const requestedAt = new Date(Date.now() - 2_000);
    await test.step("a person with an account is sent a reset link", async () => {
      await askForResetLink(person.email);
    });

    await test.step("the link sets a new password", async () => {
      const email = await queuedEmail(person.email, "reset-password", { after: requestedAt });
      await page.goto(linkOf(email, "resetLink"), { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("heading", { name: "Choose new password" })).toBeVisible();
      await page.getByLabel("New password").fill(THROWAWAY_NEW_PASSWORD);
      await page.getByRole("button", { name: "Update password" }).click();
      // The reset ends by restarting the sign-in the person came from.
      await expect(page.getByRole("button", { name: /sign in|continue/i }).first()).toBeVisible({
        timeout: 30_000,
      });
    });

    await test.step("the same link cannot be used a second time", async () => {
      const email = await queuedEmail(person.email, "reset-password", { after: requestedAt });
      await page.goto(linkOf(email, "resetLink"), { waitUntil: "domcontentloaded" });
      await expect(page.getByText(/invalid, expired or has already been used/i)).toBeVisible({
        timeout: 30_000,
      });
      await expect(page.getByRole("button", { name: "Update password" })).toBeHidden();
    });

    await test.step("the old password is refused and the new one signs in", async () => {
      flushAuthRateLimits();
      await page.context().clearCookies();
      await page.goto("/api/auth/login?returnTo=%2Faccount", { waitUntil: "domcontentloaded" });
      await page
        .locator('#email, input[name="email"], input[type="email"]')
        .first()
        .fill(person.email);
      await page.getByRole("button", { name: /^continue$/i }).click();
      await page.locator('input[name="password"]').first().fill(person.password);
      await page
        .getByRole("button", { name: /sign in|log in|continue/i })
        .first()
        .click();
      await expect(
        page.getByRole("alert").filter({ hasText: /invalid email or password/i }),
      ).toBeVisible({
        timeout: 30_000,
      });
      flushAuthRateLimits();
      await page.context().clearCookies();
      await signInAccount(page, { ...person, password: THROWAWAY_NEW_PASSWORD }, "/account");
      await expect(page).toHaveURL((url) => url.pathname === "/account");
    });
  });
});
