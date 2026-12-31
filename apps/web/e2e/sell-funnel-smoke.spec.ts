/**
 * Sell With Us funnel smoke tests.
 *
 * Requires:
 *   PLAYWRIGHT_E2E=1
 *   PLAYWRIGHT_BASE_URL
 *   Optional: PLAYWRIGHT_CLIENT_EMAIL / PLAYWRIGHT_CLIENT_PASSWORD for auth handoff
 *
 * Run: PLAYWRIGHT_E2E=1 pnpm --filter @auction/web test:e2e -- e2e/sell-funnel-smoke.spec.ts
 */
import { expect, test } from "@playwright/test";
import { clientSession } from "./helpers/auth";

const enabled = process.env.PLAYWRIGHT_E2E === "1";
const skipReason = "Set PLAYWRIGHT_E2E=1 and start apps/web (pnpm dev).";

const clientEmail = process.env.PLAYWRIGHT_CLIENT_EMAIL ?? "";
const clientPassword = process.env.PLAYWRIGHT_CLIENT_PASSWORD ?? "";

test.describe("sell funnel smoke @journey", () => {
  test("/sell shows the offer, how it works, departments and fees", async ({ page }) => {
    test.skip(!enabled, skipReason);

    const res = await page.goto("/sell");
    expect(res?.ok()).toBeTruthy();
    await expect(page.locator("#main-content")).toBeVisible();
    await expect(page.getByRole("heading", { name: /sell with lax bid/i, level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", { name: /how it works/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: /fees in plain words/i })).toBeVisible();
    const sellLinks = page.getByRole("link", { name: /^start a submission$/i });
    await expect(sellLinks.first()).toHaveAttribute("href", /^\/selling\/new/);
  });

  test("/sell#departments exposes department grid", async ({ page }) => {
    test.skip(!enabled, skipReason);

    const res = await page.goto("/sell#departments");
    expect(res?.ok()).toBeTruthy();
    await expect(page.getByRole("heading", { name: /^departments$/i })).toBeVisible();
    await expect(page.getByTestId("sell-department-watches-clocks")).toBeVisible();
    await expect(page.getByTestId("sell-department-motor-cars")).toBeVisible();
  });

  test("/sell/how-to-sell keeps the step by step guide", async ({ page }) => {
    test.skip(!enabled, skipReason);

    const res = await page.goto("/sell/how-to-sell");
    expect(res?.ok()).toBeTruthy();
    await expect(page.getByRole("heading", { name: /how to sell, step by step/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: /prepare your work/i })).toBeVisible();
  });

  test("mega menu sell column links to departments and vertical landings", async ({ page }) => {
    test.skip(!enabled, skipReason);

    await page.goto("/");
    await page.getByRole("button", { name: /^sell$/i }).hover();
    await expect(page.getByRole("link", { name: /what we accept/i })).toHaveAttribute(
      "href",
      "/sell#departments",
    );
    await expect(page.getByRole("link", { name: /watches & clocks/i })).toHaveAttribute(
      "href",
      "/sell/watches",
    );
    await expect(page.getByRole("link", { name: /prints & editions/i })).toHaveAttribute(
      "href",
      "/sell/prints",
    );
  });

  test("/sell/estate landing routes its CTA into the form", async ({ page }) => {
    test.skip(!enabled, skipReason);

    const res = await page.goto("/sell/estate");
    expect(res?.ok()).toBeTruthy();
    await expect(page.getByRole("heading", { name: /estate & collections/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /^start a submission$/i }).first()).toHaveAttribute(
      "href",
      /^\/selling\/new/,
    );
  });

  test("login with intent=sell hands off to hosted sign-up", async ({ page }) => {
    test.skip(!enabled, skipReason);

    await page.goto("/login?next=/selling/new&intent=sell");
    await page.waitForURL(/\/sign-up\?/, { timeout: 30_000, waitUntil: "domcontentloaded" });
    expect(new URL(page.url()).searchParams.get("client_id")).toBe("lax-bid-web");
  });

  test("authenticated user can open new submission wizard", async ({ page }) => {
    test.skip(!enabled, skipReason);
    test.skip(
      !clientEmail || !clientPassword,
      "Set PLAYWRIGHT_CLIENT_EMAIL and PLAYWRIGHT_CLIENT_PASSWORD",
    );

    await clientSession(page);
    await page.goto("/selling/new");
    // Someone who can sell for more than one account chooses who is selling first.
    const toWork = page.getByTestId("sell-flow-continue");
    const basics = page.getByTestId("submission-wizard-step-basics");
    await expect(toWork.or(basics).first()).toBeVisible({ timeout: 15_000 });
    if (await toWork.isVisible()) await toWork.click();

    await expect(page.getByTestId("submission-wizard-step-basics")).toBeVisible({
      timeout: 15_000,
    });
  });
});
