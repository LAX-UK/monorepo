import { type Page, expect, test } from "@playwright/test";
import { resolveSaleRoutes } from "./public-routes";

/**
 * A page stays standing when code it loads after it is up cannot be fetched: the connection
 * drops, or a redirect cancels the request and the retry finds the browser offline. Each part
 * loaded that way fails on its own; none may replace the page with "Something went wrong".
 *
 * Every script the server's page names (its script tags and the components its payload lists)
 * loads as usual. Any other script, which is code fetched later in the browser, fails as if the
 * browser were offline.
 */

const enabled = process.env.PLAYWRIGHT_E2E === "1";
const skipReason = "Set PLAYWRIGHT_E2E=1, PLAYWRIGHT_BASE_URL, and start the seeded stack.";

const CHUNK_PATH = /(?:\/_next\/)?static\/chunks\/[^"'\\\s]+?\.js/g;

/** The script paths a page's HTML names, as `/_next/static/chunks/…`. */
function namedChunks(html: string): Set<string> {
  return new Set(
    [...html.matchAll(CHUNK_PATH)].map(([path]) =>
      path.startsWith("/_next/") ? path : `/_next/${path}`,
    ),
  );
}

/** Lets the page's own scripts through and fails every script fetched later. Returns the failures. */
async function failLateCode(page: Page): Promise<string[]> {
  const named = new Set<string>();
  const failed: string[] = [];
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.resourceType() === "document") {
      const response = await route.fetch();
      const html = await response.text();
      for (const path of namedChunks(html)) named.add(path);
      await route.fulfill({ response, body: html });
      return;
    }
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/_next/static/chunks/") && !named.has(pathname)) {
      failed.push(pathname);
      await route.abort("internetdisconnected");
      return;
    }
    await route.continue();
  });
  return failed;
}

let salePath: string | null = null;

test.describe("pages whose later code cannot be fetched @smoke", () => {
  test.skip(!enabled, skipReason);

  test.beforeAll(async ({ request }) => {
    const routes = await resolveSaleRoutes(request);
    salePath = (routes.find((r) => r.name === "sale-hybrid") ?? routes[0])?.path ?? null;
  });

  for (const target of [
    { name: "home", path: () => "/" },
    { name: "sale", path: () => salePath },
  ]) {
    test(`${target.name}: the page stays standing`, async ({ page }) => {
      const path = target.path();
      test.skip(path == null, "No seeded sale");
      const failed = await failLateCode(page);

      await page.goto(path as string);
      await expect(page.locator("body header").first()).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      // Let every part the page loads later try, fail and try again.
      await page.waitForLoadState("networkidle");

      expect(failed.length, "some code was fetched after the page was up").toBeGreaterThan(0);
      await expect(page.getByText("Something went wrong")).toHaveCount(0);
      await expect(page.locator("body header").first()).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    });
  }
});
