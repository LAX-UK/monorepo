import { type Page, expect, test } from "@playwright/test";
import { signedOutState } from "./helpers/account-auth-state";
import { type AccountCredentials, accountE2eEnabled, signInAccount } from "./helpers/account-e2e";
import { flushAuthRateLimits } from "./helpers/flush-auth-rate-limits";
import {
  type ThrowawayPerson,
  createThrowawayPerson,
  removeThrowawayPerson,
  throwawaySkipReason,
} from "./helpers/throwaway-person";
import { totpCode } from "./helpers/totp";

/**
 * Plan X-05 (and I-11, I-12 for the Account half): two-step set-up from LAX Account, the code
 * challenge on the next sign-in, and backup codes. R-AA1: a backup code works once.
 *
 * The person is made for the run and removed after it, so the shared check accounts never get a
 * second step. The authenticator is simulated from the manual key the set-up page shows.
 */

const SECURITY = "/account/security";

type Enrolment = { secret: string; backupCodes: string[] };

/** Turns two-step on from the Account security page through the hosted set-up page. */
async function enrolAuthenticator(
  page: Page,
  person: AccountCredentials,
  { forgetBrowser = true } = {},
): Promise<Enrolment> {
  await page.goto(SECURITY);
  await page.getByRole("link", { name: /turn it on/i }).click();
  await expect(page.getByRole("heading", { name: "Set up two-step verification" })).toBeVisible({
    timeout: 45_000,
  });
  await page.locator("#setup-password").fill(person.password);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.locator("#setup-secret")).toContainText("Manual key:");
  const secret = (await page.locator("#setup-secret").innerText())
    .replace("Manual key:", "")
    .replace(/\s+/g, "");
  await page.locator("#setup-totp-code").fill(totpCode(secret));
  await page.getByRole("button", { name: "Verify and continue" }).click();
  await expect(page.locator("#setup-backup-list")).toBeVisible();
  const backupCodes = (await page.locator("#setup-backup-list").innerText())
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  await page.locator("#setup-finish-btn").click();
  // The finish button hands back to sign-in. The sign-in made before two-step still stands, so
  // the person comes back later as a new visitor: every cookie goes, as when a browser is closed
  // for good. (Signing out right after set-up is its own, fixme'd journey below.)
  if (forgetBrowser) await page.context().clearCookies();
  return { secret, backupCodes };
}

/** Ends this browser's sign-in through Sign out in the avatar menu. */
async function signOut(page: Page): Promise<void> {
  // With no sign-in left, Account's landing page starts a new one at the sign-in service.
  const authorize = page.waitForRequest(
    (req) => new URL(req.url()).pathname.endsWith("/oauth2/authorize"),
    { timeout: 45_000 },
  );
  await page.getByRole("button", { name: /^Account menu for / }).click();
  await page
    .locator('form[action="/api/auth/logout"]')
    .getByRole("button", { name: "Sign out" })
    .click();
  await authorize;
}

/** Signs in with the password only and stops where the sign-in service asks for the code. */
async function signInToChallenge(page: Page, person: AccountCredentials): Promise<void> {
  await page.goto(`/api/auth/login?returnTo=${encodeURIComponent(SECURITY)}`, {
    waitUntil: "domcontentloaded",
  });
  await page.locator("#email").fill(person.email);
  await page.getByRole("button", { name: /^continue$/i }).click();
  await page.locator("#password").fill(person.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/two-factor", { timeout: 45_000 });
}

test.describe("Account two-step verification @journey", () => {
  test.skip(!accountE2eEnabled || throwawaySkipReason !== null, throwawaySkipReason ?? "");
  test.use({ storageState: signedOutState });
  test.beforeEach(() => flushAuthRateLimits());

  let person: ThrowawayPerson;
  test.beforeEach(async () => {
    person = await createThrowawayPerson("2fa");
  });
  test.afterEach(async () => {
    await removeThrowawayPerson(person);
  });

  test("set up, answer the code challenge, and use a backup code once (X-05, I-11, I-12, R-AA1)", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await signInAccount(page, person, SECURITY);

    let enrolment: Enrolment | undefined;
    await test.step("two-step set-up shows the backup codes", async () => {
      enrolment = await enrolAuthenticator(page, person);
      expect(enrolment.backupCodes.length).toBeGreaterThan(1);
    });
    if (!enrolment) throw new Error("set-up did not finish");
    const { secret, backupCodes } = enrolment;
    const [firstBackup, secondBackup] = backupCodes;
    if (!firstBackup || !secondBackup) throw new Error("expected at least two backup codes");

    await test.step("the next sign-in asks for a code and refuses a wrong one", async () => {
      await signInToChallenge(page, person);
      // The wrong code differs from the codes of the windows before, now and after, so it is
      // never accidentally right whichever window the server accepts.
      const valid = new Set([-1, 0, 1].map((step) => totpCode(secret, { step })));
      const wrong = ["000000", "000001"].find((code) => !valid.has(code)) ?? "000002";
      await page.locator("#totp-code").fill(wrong);
      await page.getByRole("button", { name: "Verify", exact: true }).click();
      await expect(page.locator("#error")).toBeVisible();
      await expect(page).toHaveURL((url) => url.pathname === "/two-factor");
    });

    await test.step("a backup code completes the sign-in once", async () => {
      await page.locator("#backup-code").fill(firstBackup.replace("-", " "));
      await page.getByRole("button", { name: "Use backup code" }).click();
      await page.waitForURL((url) => url.pathname === SECURITY && url.port === "3040", {
        timeout: 60_000,
      });
      await expect(page.getByRole("link", { name: /^Two-step verification\s*On/ })).toBeVisible();
    });

    await signOut(page);

    await test.step("the same backup code is refused the second time", async () => {
      await signInToChallenge(page, person);
      await page.locator("#backup-code").fill(firstBackup.replace("-", " "));
      await page.getByRole("button", { name: "Use backup code" }).click();
      await expect(page.locator("#error")).toContainText(/backup code didn't work/i);
      await expect(page).toHaveURL((url) => url.pathname === "/two-factor");
    });

    await test.step("a different backup code still works", async () => {
      await page.locator("#backup-code").fill(secondBackup.replace("-", " "));
      await page.getByRole("button", { name: "Use backup code" }).click();
      await page.waitForURL((url) => url.pathname === SECURITY && url.port === "3040", {
        timeout: 60_000,
      });
    });
    await signOut(page);
  });

  test("a code from the authenticator completes the challenge (I-12)", async ({ page }) => {
    test.setTimeout(90_000);
    await signInAccount(page, person, SECURITY);
    const { secret } = await enrolAuthenticator(page, person);

    await signInToChallenge(page, person);
    // Set-up spent the current window's code, so the next window's is used: deterministic, and
    // it needs no wait for the clock.
    await page.locator("#totp-code").fill(totpCode(secret, { step: 1 }));
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    await page.waitForURL((url) => url.pathname === SECURITY && url.port === "3040", {
      timeout: 60_000,
    });
    await signOut(page);
  });

  test("signing out straight after turning two-step on ends the sign-in (X-05)", async ({
    page,
  }) => {
    // Product bug found by this check: in the browser that has just enrolled, Sign out in LAX
    // Account reaches the sign-in service's "We couldn't verify that request" page and the
    // sign-in is not ended. Tracked in #1735. Remove this line when it is fixed.
    test.fixme(true, "#1735: Sign out right after two-step set-up does not end the sign-in");
    test.setTimeout(90_000);
    await signInAccount(page, person, SECURITY);
    // Keep the browser's cookies: the bug only shows in the browser that has just enrolled.
    await enrolAuthenticator(page, person, { forgetBrowser: false });
    await page.goto(SECURITY);
    await signOut(page);
  });
});
