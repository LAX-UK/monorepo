import { expect, test } from "@playwright/test";
import { flushAuthRateLimits } from "./helpers/auth";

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

  // R-AA4: a `next` that hides a line break or a tab must not survive into the sign-in redirect,
  // raw or encoded, so a crafted link cannot send someone to another site after sign-in.
  for (const [label, next] of [
    ["an encoded line break", "/%0d%0a//evil.example"],
    ["an encoded tab inside a host-like path", "/%09/evil.example"],
    ["an encoded line break inside a normal path", "/sales/%0Afoo"],
  ] as const) {
    test(`next with ${label} is dropped before hosted auth starts`, async ({ page }) => {
      test.skip(!enabled, skipReason);
      await page.goto(`/login?next=${next}`);
      await page.waitForURL(/\/(login|oauth2\/authorize|api\/auth\/login)/, { timeout: 30_000 });
      const landed = decodeURIComponent(page.url());
      expect(landed).not.toContain("evil.example");
      expect(landed).not.toMatch(/[\r\n\t]/);
    });
  }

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
