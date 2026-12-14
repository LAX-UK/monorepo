import { expect, test } from "@playwright/test";
import { signedOutState } from "./helpers/account-auth-state";
import { accountE2eEnabled, signInAccount } from "./helpers/account-e2e";
import { flushAuthRateLimits } from "./helpers/flush-auth-rate-limits";
import {
  type ThrowawayPerson,
  createThrowawayPerson,
  removeThrowawayPerson,
  throwawaySkipReason,
} from "./helpers/throwaway-person";

/**
 * Plan X-02 (sign-out half) and I-07 for lax account: Sign out in the avatar menu ends this
 * browser's sign-in, the next Account page asks to sign in again, and a sign-out request from
 * another origin is refused. The person is made for the run, so no seeded session is ended.
 */

test.describe("Account sign-out @journey", () => {
  test.skip(!accountE2eEnabled || throwawaySkipReason !== null, throwawaySkipReason ?? "");
  test.use({ storageState: signedOutState });
  test.beforeEach(() => flushAuthRateLimits());

  let person: ThrowawayPerson;
  test.beforeEach(async () => {
    person = await createThrowawayPerson("signout");
  });
  test.afterEach(async () => {
    await removeThrowawayPerson(person);
  });

  test("Sign out ends the sign-in; a forged sign-out does not (X-02, I-07)", async ({ page }) => {
    test.setTimeout(120_000);
    await signInAccount(page, person, "/account");

    await test.step("a sign-out request from another origin is refused and changes nothing", async () => {
      const forged = await page.request.post("/api/auth/logout", {
        headers: { origin: "https://evil.example" },
        failOnStatusCode: false,
        maxRedirects: 0,
      });
      expect(forged.status()).toBe(403);
      await page.goto("/account");
      await expect(page).toHaveURL((url) => url.pathname === "/account");
    });

    await test.step("Sign out in the avatar menu ends the sign-in and Account asks to sign in again", async () => {
      // Signing out ends at the sign-in service's end-session address, then back to Account's
      // landing page, which (with no sign-in left) starts a new sign-in.
      const authorize = page.waitForRequest(
        (req) => new URL(req.url()).pathname.endsWith("/oauth2/authorize"),
        { timeout: 45_000 },
      );
      await page.getByRole("button", { name: /^Account menu for / }).click();
      await page
        .locator('form[action="/api/auth/logout"]')
        .getByRole("button", { name: "Sign out" })
        .click();
      const url = new URL((await authorize).url());
      expect(url.searchParams.get("client_id")).toBe("lax-account-web");
    });

    await test.step("a page that needs sign-in no longer opens", async () => {
      await page.goto("/account/security", { waitUntil: "domcontentloaded" });
      await expect(page).not.toHaveURL(
        (u) => u.port === "3040" && u.pathname.startsWith("/account"),
      );
    });
  });
});
