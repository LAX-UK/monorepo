import { expect, test } from "@playwright/test";
import { signedOutState } from "./helpers/account-auth-state";
import { accountE2eEnabled } from "./helpers/account-e2e";
import { linkOf, queuedEmail } from "./helpers/email-outbox";
import { flushAuthRateLimits } from "./helpers/flush-auth-rate-limits";
import {
  type ThrowawayPerson,
  createThrowawayPerson,
  readPerson,
  removeQueuedEmails,
  removeThrowawayPerson,
  throwawaySkipReason,
} from "./helpers/throwaway-person";

/**
 * Plan I-02: a new person gets a verification email; opening its link verifies the address, and a
 * link that has been tampered with does not. The email is read from the stack's own email queue
 * (the test mail capture), never from a real inbox.
 */

test.describe("Email verification @journey", () => {
  test.skip(!accountE2eEnabled || throwawaySkipReason !== null, throwawaySkipReason ?? "");
  test.use({ storageState: signedOutState });
  test.beforeEach(() => flushAuthRateLimits());

  let person: ThrowawayPerson;
  let signedUpAt: Date;
  test.beforeEach(async () => {
    signedUpAt = new Date(Date.now() - 2_000);
    person = await createThrowawayPerson("verify");
  });
  test.afterEach(async () => {
    await removeQueuedEmails(person.email);
    await removeThrowawayPerson(person);
  });

  test("the emailed link verifies the address; a tampered link does not (I-02)", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const email = await queuedEmail(person.email, "verify-email", { after: signedUpAt });
    const link = linkOf(email, "verificationUrl");

    await test.step("a new address starts unverified", async () => {
      expect((await readPerson(person)).emailVerified).toBe(false);
    });

    await test.step("a link with a damaged token leaves the address unverified", async () => {
      const damaged = new URL(link);
      const token = damaged.searchParams.get("token") ?? "";
      damaged.searchParams.set("token", `${token.slice(0, -4)}AAAA`);
      await page.goto(damaged.toString(), { waitUntil: "domcontentloaded" });
      expect((await readPerson(person)).emailVerified).toBe(false);
    });

    await test.step("the real link verifies the address and a welcome email follows", async () => {
      await page.goto(link, { waitUntil: "domcontentloaded" });
      await expect.poll(async () => (await readPerson(person)).emailVerified).toBe(true);
      const welcome = await queuedEmail(person.email, "welcome", { after: signedUpAt });
      expect(welcome.template).toBe("welcome");
    });
  });
});
