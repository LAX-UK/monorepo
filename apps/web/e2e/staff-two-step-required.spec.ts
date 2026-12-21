import type { Browser, Page } from "@playwright/test";
import {
  e2eEnabled,
  e2eSkipReason,
  flushAuthRateLimits,
  gotoAdminPath,
  staffLogin,
} from "./helpers/auth";
import { expect, test } from "./helpers/auth.fixture";

/**
 * I-13 and R-AA3 (sign-in audit, P0-3): with the staff two-step policy on, a staff member who has
 * no authenticator app is sent to set one up on their very first sign-in, and no admin page loads
 * until they have. The check signs in as a seeded staff account that has never enrolled, in a
 * fresh browser, and never completes enrolment.
 *
 * The policy is shared by every sign-in in the run, so the spec turns it on only for the
 * duration of the check and always puts it back as it found it.
 */

const UNENROLLED_STAFF_EMAIL =
  process.env.PLAYWRIGHT_UNENROLLED_STAFF_EMAIL ?? "staff-auction-mgr@lax.bid";
const UNENROLLED_STAFF_PASSWORD =
  process.env.PLAYWRIGHT_UNENROLLED_STAFF_PASSWORD ?? "Password123!";

async function readPolicy(page: Page): Promise<boolean> {
  const res = await page.request.get("/api/bff/admin/security/staff-two-factor");
  expect(res.ok(), `policy read answered ${res.status()}`).toBe(true);
  const body = (await res.json()) as { data: { policy: { required: boolean } } };
  return body.data.policy.required;
}

async function setPolicy(page: Page, origin: string, required: boolean): Promise<void> {
  const res = await page.request.put("/api/bff/admin/security/staff-two-factor", {
    headers: { origin, "content-type": "application/json" },
    data: { required },
  });
  expect(res.ok(), `policy write answered ${res.status()}`).toBe(true);
}

/** Signs in on the hosted page without waiting for a destination, so the next stop can be seen. */
async function submitHostedSignIn(page: Page, next: string): Promise<void> {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  const email = page.locator("#email");
  await email.waitFor({ state: "visible", timeout: 30_000 });
  await email.fill(UNENROLLED_STAFF_EMAIL);
  const cont = page.getByRole("button", { name: /^continue$/i });
  if (await cont.isVisible().catch(() => false)) await cont.click();
  const password = page.locator('input[name="password"], input[autocomplete="current-password"]');
  await password.first().waitFor({ state: "visible", timeout: 20_000 });
  await password.first().fill(UNENROLLED_STAFF_PASSWORD);
  await page.getByRole("button", { name: /^sign in$/i }).click();
}

async function freshContext(browser: Browser, baseURL: string) {
  // An empty saved state: the project's own staff session must not leak into the fresh browser.
  const context = await browser.newContext({
    baseURL,
    storageState: { cookies: [], origins: [] },
  });
  return { context, page: await context.newPage() };
}

// `@staff-policy`: the policy is on for the duration of the check, and any other password sign-in
// of an unenrolled staff account in that window would be sent to set-up. So this runs in a step of
// its own (`test:e2e:staff-policy`), one at a time.
test.describe("staff two-step required on first sign-in @journey @staff-policy", () => {
  test.skip(!e2eEnabled, e2eSkipReason);
  // Changing the policy is a step-up action, which needs a sign-in less than 15 minutes old, and
  // the saved sessions are minted once before the run. So the administrator signs in again here.
  test.use({ storageState: { cookies: [], origins: [] } });

  test("an unenrolled staff member is sent to set-up and cannot reach admin", async ({
    browser,
    baseURL,
    page: adminPage,
  }) => {
    test.setTimeout(180_000);
    flushAuthRateLimits();

    const origin = baseURL ?? "http://localhost:3000";
    const admin = await freshContext(browser, origin);
    // The administrator's own sign-in is only used to read and change the policy.
    await staffLogin(adminPage);
    await gotoAdminPath(adminPage, "/admin");
    const wasRequired = await readPolicy(adminPage);

    try {
      await test.step("the policy is on", async () => {
        if (!wasRequired) await setPolicy(adminPage, origin, true);
        expect(await readPolicy(adminPage)).toBe(true);
      });

      await test.step("password sign-in lands on two-step set-up, not admin", async () => {
        await submitHostedSignIn(admin.page, "/admin");
        await admin.page.waitForURL(/\/two-factor\/setup/, { timeout: 45_000 });
        expect(admin.page.url()).toContain("required_by=staff");
        await expect(
          admin.page.getByRole("heading", { name: /two-step|authenticator/i }).first(),
        ).toBeVisible();
      });

      await test.step("admin pages do not load before enrolment", async () => {
        await admin.page.goto("/admin", { waitUntil: "domcontentloaded" });
        await expect(admin.page).not.toHaveURL(/\/admin(\/|$|\?)/);
        await expect(
          admin.page.getByRole("heading", {
            name: /^(Home|Good (morning|afternoon|evening), .+)$/,
            level: 1,
          }),
        ).toHaveCount(0);
      });
    } finally {
      if ((await readPolicy(adminPage).catch(() => wasRequired)) !== wasRequired) {
        await setPolicy(adminPage, origin, wasRequired);
      }
      await admin.context.close();
    }
  });
});
