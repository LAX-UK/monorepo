import type { Page } from "@playwright/test";
import { dismissStaffPaletteIfOpen, gotoAdminPath } from "./auth";
import { expect } from "./auth.fixture";

export const HOME_VIEWPORTS = [
  { name: "1440", width: 1440, height: 900 },
  { name: "375", width: 375, height: 812 },
] as const;
export const HOME_SCHEMES = ["light", "dark"] as const;

/** Opens Home at a size and colour scheme, and waits until every block has streamed in. */
export async function openHome(
  page: Page,
  viewport: (typeof HOME_VIEWPORTS)[number],
  scheme: (typeof HOME_SCHEMES)[number],
  path = "/admin",
): Promise<void> {
  await page.setViewportSize({ width: viewport.width, height: viewport.height });
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
  await gotoAdminPath(page, path);
  await dismissStaffPaletteIfOpen(page);
  // The title is the greeting ("Good morning, Alex"), or plain "Home" when the name is unknown.
  await expect(
    page.getByRole("heading", { name: /^(Home|Good (morning|afternoon|evening), .+)$/, level: 1 }),
  ).toBeVisible({
    timeout: 60_000,
  });
  // A block that is still loading is marked busy; Home is settled when none is.
  await expect(page.locator('#main-content [aria-busy="true"]')).toHaveCount(0, {
    timeout: 60_000,
  });
}

/** What a failed render or a failed block would leave in the page. */
export async function expectNoFailedBlocks(page: Page): Promise<void> {
  const main = page.locator("#main-content");
  // A block that failed says so in its own title. Today is left out: its timeline also reads the
  // data-requests source, which needs the identity service's client credentials that the e2e
  // stack does not configure, so on a quiet day it reports itself as failed here ("Some events
  // could not load", or the whole block). Every other block must be healthy.
  await expect(
    main.getByText(/(could not|couldn.t) load/i).filter({ hasNotText: /^(Some events|Today)/ }),
  ).toHaveCount(0);
  const html = await page.content();
  expect(html).not.toMatch(/Digest:\s*\d+/i);
  await expect(page.getByRole("heading", { name: /something went wrong/i })).toHaveCount(0);
}
