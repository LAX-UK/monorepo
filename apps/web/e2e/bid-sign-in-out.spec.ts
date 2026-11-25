import { type Page, expect } from "@playwright/test";
import {
  clientLogin,
  dismissCookieConsentIfVisible,
  e2eEnabled,
  e2eSkipReason,
  flushAuthRateLimits,
} from "./helpers/auth";
import { test } from "./helpers/test";

/**
 * Plan I-04 and I-07: sign in to LAX Bid through the hosted page, hold a host-only session, and
 * sign out through Bid's own sign-out. Signing out is a POST from Bid's own origin only: a plain
 * GET and a request from another origin leave the person signed in.
 *
 * The spec signs in itself (the `test` from helpers ends whatever it signs in), so it never
 * touches the saved sessions other specs share.
 */

const accountMenu = (page: Page) =>
  page.getByRole("button", { name: /^(?:account menu|your accounts), /i });
const guestMenu = (page: Page) => page.getByRole("button", { name: "Account menu", exact: true });

async function meStatus(page: Page): Promise<number> {
  return (await page.request.get("/api/auth/me", { failOnStatusCode: false })).status();
}

test.describe("Bid sign-in and sign-out @journey", () => {
  test.skip(!e2eEnabled, e2eSkipReason);
  test.beforeEach(() => flushAuthRateLimits());

  test("sign-in holds a host-only session; only a same-origin POST signs out (I-04, I-07)", async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    const origin = new URL(baseURL ?? "http://localhost:3000").origin;

    await test.step("signing in lands signed in, and the session is known to the BFF", async () => {
      await clientLogin(page);
      // Sign-in can still be handing on to the person's landing page; a navigation that lands
      // in the middle of that is aborted or can stall, so each try is bounded and it is retried
      // until the hand-on is over.
      await expect(async () => {
        await page.goto("/", { waitUntil: "domcontentloaded", timeout: 8_000 });
      }).toPass({ timeout: 30_000 });
      await expect(accountMenu(page)).toBeVisible({ timeout: 15_000 });
      expect(await meStatus(page)).toBe(200);
    });

    await test.step("the session cookie is host-only: it carries no Domain attribute", async () => {
      const cookies = await page.context().cookies(origin);
      const session = cookies.find((cookie) => /lax-bid-session/.test(cookie.name));
      expect(session, "Bid's session cookie is set").toBeDefined();
      expect(session?.httpOnly).toBe(true);
      // A cookie with a Domain attribute is reported with a leading dot; a host-only one is not.
      expect(session?.domain.startsWith(".")).toBe(false);
    });

    await test.step("a plain GET to the sign-out address does not sign anyone out", async () => {
      const get = await page.request.get("/api/auth/logout", {
        maxRedirects: 0,
        failOnStatusCode: false,
      });
      expect(get.status()).toBeGreaterThanOrEqual(400);
      expect(await meStatus(page)).toBe(200);
    });

    await test.step("a sign-out request from another origin is refused", async () => {
      const forged = await page.request.post("/api/auth/logout", {
        headers: { origin: "https://evil.example" },
        failOnStatusCode: false,
      });
      expect(forged.status()).toBe(403);
      expect(await meStatus(page)).toBe(200);
    });

    await test.step("Sign out in the account menu ends the session", async () => {
      await page.goto("/");
      await dismissCookieConsentIfVisible(page);
      const signOut = page.getByRole("menuitem", { name: /sign out/i });
      // The menu opens only once the header has hydrated, so a click before that is lost.
      await expect(async () => {
        if (!(await signOut.isVisible())) await accountMenu(page).click();
        await signOut.click({ timeout: 2_000 });
      }).toPass({ timeout: 15_000 });
      await expect(guestMenu(page)).toBeVisible({ timeout: 20_000 });
      expect(await meStatus(page)).toBe(401);
    });

    await test.step("a page that needs sign-in now sends the person to sign in", async () => {
      const res = await page.request.get("/bids", { maxRedirects: 0, failOnStatusCode: false });
      expect(res.status()).toBeGreaterThanOrEqual(300);
      expect(res.status()).toBeLessThan(400);
      expect(res.headers().location ?? "").toMatch(/login|authorize/);
    });
  });
});
