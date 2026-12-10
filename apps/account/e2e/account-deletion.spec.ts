import { expect, test } from "@playwright/test";
import { signOutContext } from "../../../scripts/ci/e2e-sign-out.mjs";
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
 * Plan X-11: ask for the account to be deleted, see the scheduled-deletion notice on every page,
 * then keep the account. The person is made for the run (a new person has nothing in flight, so
 * nothing blocks deletion) and removed after it; no seeded account is ever put into deletion.
 */

const DELETE = "/account/security/delete";

test.describe("Account deletion request and cancel @journey", () => {
  test.skip(!accountE2eEnabled || throwawaySkipReason !== null, throwawaySkipReason ?? "");
  test.use({ storageState: signedOutState });
  test.beforeEach(() => flushAuthRateLimits());

  let person: ThrowawayPerson;
  test.beforeEach(async () => {
    person = await createThrowawayPerson("delete");
  });
  test.afterEach(async () => {
    await removeThrowawayPerson(person);
  });

  test("a deletion request is scheduled, shown everywhere, and can be cancelled (X-11)", async ({
    page,
    context,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    await signInAccount(page, person, DELETE);

    await test.step("the page offers a data download first, then the typed confirmation", async () => {
      await expect(page.getByRole("heading", { name: "Delete your lax account" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Delete my account" })).toBeDisabled();
    });

    await test.step("typing the phrase and confirming schedules the deletion", async () => {
      const prompt = await page.getByText(/^Type .* to confirm$/).innerText();
      const phrase = prompt
        .replace(/^Type\s+/, "")
        .replace(/\s+to confirm$/, "")
        .trim();
      expect(phrase.length).toBeGreaterThan(0);
      await page.getByLabel(/^Type .* to confirm$/).fill(phrase);
      await page.getByRole("button", { name: "Delete my account" }).click();
      await expect(
        page.getByRole("heading", { name: "Your account is scheduled for deletion" }),
      ).toBeVisible({ timeout: 30_000 });
    });

    await test.step("every other page shows when the account will be deleted", async () => {
      await page.goto("/account");
      await expect(page.getByText(/Your account will be deleted on /)).toBeVisible();
      await page.goto("/account/security");
      await expect(page.getByText(/Your account will be deleted on /)).toBeVisible();
    });

    await test.step("keeping the account cancels the deletion", async () => {
      await page.goto(DELETE);
      await page.getByRole("button", { name: "Cancel deletion" }).click();
      await expect(page.getByRole("heading", { name: "Delete your lax account" })).toBeVisible({
        timeout: 30_000,
      });
      await page.goto("/account");
      await expect(page.getByText(/Your account will be deleted on /)).toHaveCount(0);
    });

    await signOutContext(context, { origin: baseURL ?? "http://localhost:3040", force: true });
  });
});
