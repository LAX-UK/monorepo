import { randomBytes } from "node:crypto";
import { type Page, expect, test } from "@playwright/test";
import { signedOutState } from "./helpers/account-auth-state";
import { accountE2eEnabled, signInAccount } from "./helpers/account-e2e";
import {
  linkOf,
  noEmailQueued,
  onThisStack,
  queuedEmail,
  queuedEmailCount,
} from "./helpers/email-outbox";
import { flushAuthRateLimits } from "./helpers/flush-auth-rate-limits";
import {
  type ThrowawayPerson,
  ageSignIns,
  createThrowawayPerson,
  readPerson,
  removeQueuedEmails,
  removeThrowawayPerson,
  throwawaySkipReason,
} from "./helpers/throwaway-person";

/**
 * Plans X-08, X-06 and I-14 on lax account: changing the email address needs a recent sign-in.
 * With an older one the page asks "Confirm it's you"; cancelling leaves nothing changed, and
 * confirming in the small sign-in window lets the same action go through. Links go to the new and
 * the current address, the address switches only after both are opened, and from then on only the
 * new address signs in. Emails are read from the stack's own email queue, never from a real inbox.
 */

const PROFILE = "/account/profile";

test.describe("Email change and step-up @journey", () => {
  test.skip(!accountE2eEnabled || throwawaySkipReason !== null, throwawaySkipReason ?? "");
  test.use({ storageState: signedOutState });
  test.beforeEach(() => flushAuthRateLimits());

  let person: ThrowawayPerson;
  let newAddress: string;
  test.beforeEach(async () => {
    person = await createThrowawayPerson("email");
    newAddress = `e2e-email-new-${randomBytes(4).toString("hex")}@example.test`;
  });
  test.afterEach(async () => {
    await removeQueuedEmails(person.email, newAddress);
    await removeThrowawayPerson(person);
  });

  async function askForNewAddress(page: Page): Promise<void> {
    // After a cancelled confirmation the form is still open with what was typed.
    const open = page.getByRole("button", { name: "Change email" });
    const field = page.getByLabel("New email address");
    await expect(field.or(open)).toBeVisible();
    if (!(await field.isVisible())) await open.click();
    await field.fill(newAddress);
    await page.getByRole("button", { name: "Send confirmation links" }).click();
  }

  test("an older sign-in is asked to confirm, then both addresses switch the email (X-06, I-14, X-08)", async ({
    page,
    context,
  }) => {
    test.setTimeout(180_000);
    await signInAccount(page, person, PROFILE);
    await ageSignIns(person, 20);
    const startedAt = new Date(Date.now() - 2_000);

    // The page's own server calls, kept so one can be sent again without the page.
    const serverCalls: { url: string; headers: Record<string, string>; body: Buffer }[] = [];
    page.on("request", (request) => {
      const body = request.postDataBuffer();
      if (request.method() === "POST" && request.headers()["next-action"] && body) {
        serverCalls.push({ url: request.url(), headers: request.headers(), body });
      }
    });

    await test.step("cancelling Confirm it's you leaves the address as it was", async () => {
      await askForNewAddress(page);
      const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByText(/before you change/i)).toBeVisible();
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await expect(dialog).toBeHidden();
      expect((await readPerson(person)).email).toBe(person.email);
      await expect(page.getByText(/Waiting for you to confirm/)).toHaveCount(0);
      // The refusal came from the sign-in service, not the page: nothing was started or sent.
      expect(await noEmailQueued(person.email, "change-email", startedAt)).toBe(true);
      expect(await noEmailQueued(newAddress, "change-email", startedAt)).toBe(true);
    });

    await test.step("confirming in the sign-in window lets the same change go through", async () => {
      await askForNewAddress(page);
      const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
      await expect(dialog).toBeVisible();
      const popupOpened = context.waitForEvent("page");
      await dialog.getByRole("button", { name: "Continue" }).click();
      const popup = await popupOpened;
      flushAuthRateLimits();
      // The "Confirm it's you" page names the signed-in person itself and asks only for the password.
      await expect(popup.getByRole("heading", { name: "Confirm it's you" })).toBeVisible({
        timeout: 45_000,
      });
      await expect(popup.getByText(person.email)).toBeVisible();
      await popup
        .locator("#confirm-form")
        .getByRole("textbox", { name: "Password" })
        .fill(person.password);
      await popup.locator("#confirm-form").getByRole("button", { name: "Continue" }).click();
      await popup.waitForEvent("close", { timeout: 60_000 });
      await expect(page.getByText(/Waiting for you to confirm the change to/)).toBeVisible({
        timeout: 30_000,
      });
      await expect(page.getByText(newAddress)).toBeVisible();
      expect((await readPerson(person)).email).toBe(person.email);
    });

    await test.step("the sign-in service refuses the same call again once the sign-in is old, whatever the page does", async () => {
      const sent = await queuedEmailCount(newAddress, "change-email", startedAt);
      expect(sent).toBe(1);
      const call = [...serverCalls]
        .reverse()
        .find((candidate) => candidate.body.toString("utf8").includes(newAddress));
      if (!call) throw new Error("The page's change-email call was not seen");
      await ageSignIns(person, 20);
      const { host: _host, "content-length": _length, ...headers } = call.headers;
      const replay = await page.request.post(call.url, {
        headers,
        data: call.body,
        failOnStatusCode: false,
      });
      expect(await replay.text()).toContain("reauth_required");
      // Nothing was started or sent by the replay.
      expect(await queuedEmailCount(newAddress, "change-email", startedAt)).toBe(sent);
      expect((await readPerson(person)).email).toBe(person.email);
    });

    await test.step("each address gets its own link, and the address switches after both", async () => {
      const toCurrent = await queuedEmail(person.email, "change-email", { after: startedAt });
      const toNew = await queuedEmail(newAddress, "change-email", { after: startedAt });
      expect(toCurrent.vars.recipient).toBe("current");
      expect(toNew.vars.recipient).toBe("new");

      await page.goto(onThisStack(linkOf(toNew, "confirmationUrl")), {
        waitUntil: "domcontentloaded",
      });
      await page.getByRole("button", { name: "Confirm email change" }).click();
      await expect(page.getByRole("heading", { name: "One more step" })).toBeVisible({
        timeout: 30_000,
      });
      expect((await readPerson(person)).email).toBe(person.email);

      await page.goto(onThisStack(linkOf(toCurrent, "confirmationUrl")), {
        waitUntil: "domcontentloaded",
      });
      await page.getByRole("button", { name: "Confirm email change" }).click();
      await expect(
        page.getByRole("heading", { name: "Your email address has changed" }),
      ).toBeVisible({ timeout: 30_000 });
      expect((await readPerson(person)).email).toBe(newAddress);
    });

    await test.step("the old address is refused at sign-in", async () => {
      flushAuthRateLimits();
      await context.clearCookies();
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
      ).toBeVisible({ timeout: 30_000 });
    });

    await test.step("only the new address signs in", async () => {
      flushAuthRateLimits();
      await context.clearCookies();
      await signInAccount(page, { email: newAddress, password: person.password }, "/account");
      await expect(page).toHaveURL((url) => url.pathname === "/account");
    });
  });
});
