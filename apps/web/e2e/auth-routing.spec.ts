import { existsSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { flushAuthRateLimits } from "./helpers/auth";
import { roleAuthState } from "./helpers/auth-state";

const enabled = process.env.PLAYWRIGHT_E2E === "1";
const skipReason = "Set PLAYWRIGHT_E2E=1, PLAYWRIGHT_BASE_URL, and start apps/web (pnpm dev).";

test.describe("marketing auth routing @smoke", () => {
  // These go to the hosted sign-in page, which the issuer rate-limits per address.
  test.beforeEach(() => {
    if (enabled) flushAuthRateLimits();
  });

  test("login entry reaches hosted identity chrome", async ({ page }) => {
    test.skip(!enabled, skipReason);
    const res = await page.goto("/login");
    expect(res?.ok()).toBeTruthy();
    await page.waitForURL(/\/(login|oauth2\/authorize|api\/auth\/login)/, { timeout: 30_000 });
    const hostedLogin = page.locator("#login-form");
    const hostedHeading = page.getByRole("heading", { name: /sign in/i });
    await expect(hostedLogin.or(hostedHeading).first()).toBeVisible({ timeout: 30_000 });
  });

  test("unsafe next param is not preserved after edge redirect to the client area", async ({
    page,
  }) => {
    test.skip(!enabled, skipReason);
    const base = new URL(process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000");
    await page.context().addCookies([
      {
        name: "lax-bid-session",
        value: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
        domain: base.hostname,
        path: "/",
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    await page.goto("/login?next=%2F%2Fevil.com");
    await page.waitForURL(/\/auth\/post-login|\/login/, { timeout: 15_000 });
    expect(page.url()).not.toContain("evil.com");
    expect(page.url()).toMatch(/auth\/post-login|login/);
  });

  test("session_expired login entry still starts hosted auth", async ({ page }) => {
    test.skip(!enabled, skipReason);
    await page.goto("/login?session_expired=1");
    await page.waitForURL(/\/(login|oauth2\/authorize|api\/auth\/login)/, { timeout: 30_000 });
  });

  test("header sign in starts hosted auth without task-route skeleton", async ({ page }) => {
    test.skip(!enabled, skipReason);
    await page.goto("/");
    await page.getByRole("button", { name: "Account" }).click();
    await page.getByRole("menuitem", { name: "Sign in" }).click();
    await expect(page.getByTestId("auth-logo-skeleton")).toHaveCount(0);
    const hostedLogin = page.locator("#login-form");
    const hostedHeading = page.getByRole("heading", { name: /sign in/i });
    await expect(hostedLogin.or(hostedHeading).first()).toBeVisible({ timeout: 30_000 });
  });
});

// R-AA4: the `next` a person is sent to after signing in is where it is resolved, because the
// hosted sign-in address never carries it. A control character hidden in `next` (a line break or
// a tab, encoded) must be dropped, so the person lands on their default page and not on the
// attacker's address. The valid case proves the test can see `next` being followed at all.
test.describe("post-login next resolution @smoke", () => {
  test.use({ storageState: roleAuthState.client });

  test.beforeEach(() => {
    test.skip(!enabled, skipReason);
    test.skip(
      !existsSync(roleAuthState.client),
      "Mint setup-client via prepare-e2e-auth-states.mjs",
    );
  });

  test("a valid next path is followed", async ({ page }) => {
    await page.goto("/auth/post-login?next=%2Fwatching");
    await expect(page).toHaveURL(/\/watching(\?|$)/);
  });

  for (const [label, next] of [
    ["an encoded line break", "/%0D%0A//evil.example"],
    ["an encoded tab inside a host-like path", "/%09/evil.example"],
    ["an encoded line break inside a normal path", "/sales/%0A/foo"],
  ] as const) {
    test(`next with ${label} is dropped for the default page`, async ({ page }) => {
      await page.goto(`/auth/post-login?next=${next}`);
      await expect(page).toHaveURL(/\/bids(\?|$)/);
      expect(new URL(page.url()).origin).toBe(
        new URL(process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000").origin,
      );
    });
  }
});
