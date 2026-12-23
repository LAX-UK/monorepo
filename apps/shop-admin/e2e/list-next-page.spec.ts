import { createAdminApiClient } from "./support/admin-api.js";
import { requireStaffAcceptanceCredentials } from "./support/staff-credentials.js";
import { openStaffBrowserSession } from "./support/staff-session.js";
import { expect, test } from "./support/test.js";

const enabled = process.env.PLAYWRIGHT_E2E === "1";
const authBaseUrl = process.env.AUTH_BASE_URL ?? "https://test-auth.lax.bid";
/** A list pages at 50 rows. Set on a throwaway stack (CI, local) to let the spec add the rows it needs. */
const mayAddRows = process.env.LAX_E2E_SEED_PAGING === "1";
const PAGE_SIZE = 50;

/**
 * "Next page" on a LAX Admin list, in a production build.
 *
 * Every list draws its loading screen as an in-page `Suspense` boundary keyed by its query
 * (`ListBoundary`), because a boundary that stays on screen across a query-only navigation can lose
 * its retry on the React build in Next 15.5 and never commit. This spec clicks Next and Previous
 * on the artists list (a cursor list: Previous reads "First page") and requires the rows to change each time, and the loading screen to leave.
 * `src/lib/query-navigation-routes.test.ts` keeps the page shape this depends on.
 */
test.describe("list paging @e2e", () => {
  test.setTimeout(240_000);

  test("Next page shows the next page and does not stick", async ({ page, request }) => {
    test.skip(!enabled, "Set PLAYWRIGHT_E2E=1 against a production build of shop-admin");
    const baseUrl = (process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3030").replace(
      /\/+$/,
      "",
    );
    const credentials = requireStaffAcceptanceCredentials();
    const session = await openStaffBrowserSession({
      page,
      baseUrl,
      authBaseUrl,
      email: credentials.email,
      password: credentials.password,
      totpSecret: credentials.totpSecret,
    });

    const listUrl = `${session.baseUrl}/api/admin/artists?limit=100`;
    const countArtists = async () => {
      const response = await request.get(listUrl, { headers: { cookie: session.cookieHeader } });
      expect(response.ok()).toBe(true);
      const body = (await response.json()) as { items: unknown[] };
      return body.items.length;
    };
    let have = await countArtists();
    if (have <= PAGE_SIZE) {
      test.skip(
        !mayAddRows,
        `The artists list has ${have} rows; paging needs more than ${PAGE_SIZE}`,
      );
      const admin = createAdminApiClient(request, session.baseUrl);
      const run = Date.now().toString(36);
      for (let index = have; index <= PAGE_SIZE; index += 1) {
        const response = await admin.post("artists", session.cookieHeader, session.csrfToken, {
          displayName: `Paging check ${run} ${String(index).padStart(3, "0")}`,
          slug: `paging-check-${run}-${index}`,
          discipline: null,
        });
        expect(response.ok(), await response.text()).toBe(true);
      }
      have = await countArtists();
      expect(have).toBeGreaterThan(PAGE_SIZE);
    }

    // The default view is Active, which holds every row this spec adds and counts above.
    await page.goto("/artists", { waitUntil: "networkidle" });
    const firstRow = page.locator("main tbody tr a").first();
    await expect(firstRow).toBeVisible({ timeout: 30_000 });
    const firstPageHref = await firstRow.getAttribute("href");
    const pager = page.getByRole("navigation", { name: "Pagination" });

    // Next: the URL gets a cursor, the loading screen leaves, and other rows are on screen.
    await pager.getByRole("link", { name: "Next" }).click();
    await expect(page).toHaveURL(/[?&]cursor=/);
    await expect(page.locator("main [aria-busy='true']")).toHaveCount(0, { timeout: 15_000 });
    await expect(page.locator("main tbody tr a").first()).not.toHaveAttribute(
      "href",
      firstPageHref ?? "",
      { timeout: 15_000 },
    );
    await expect(page.locator("main tbody tr a").first()).toBeVisible();
    const secondPageHref = await page.locator("main tbody tr a").first().getAttribute("href");
    expect(secondPageHref).not.toBe(firstPageHref);

    // And back: the first page again, from the same list, not stuck on the second.
    await page
      .getByRole("navigation", { name: "Pagination" })
      .getByRole("link", { name: /^(Previous|First page)$/ })
      .click();
    await expect(page).not.toHaveURL(/[?&]cursor=/);
    await expect(page.locator("main tbody tr a").first()).toHaveAttribute(
      "href",
      firstPageHref ?? "",
      { timeout: 15_000 },
    );
    await expect(page.locator("main [aria-busy='true']")).toHaveCount(0);
  });
});
