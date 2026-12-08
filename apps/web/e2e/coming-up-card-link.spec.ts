import { type Page, expect, test } from "@playwright/test";

const e2eEnabled = process.env.PLAYWRIGHT_E2E === "1";
const skipReason =
  "Set PLAYWRIGHT_E2E=1 and serve apps/web with COVER_FIXTURE_REVIEW=1 (a production build " +
  "answers 404 on /dev/coming-up without it).";

const SALE = "/sales/fixture-sale-2";
/** A development server compiles the sale page on the first visit. */
const NAVIGATION_TIMEOUT = 30_000;

/** The point in the middle of an element, or `inset` px in from its top-left corner. */
async function pointOf(page: Page, selector: string, inset?: number) {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) throw new Error(`${selector} has no box`);
  return inset === undefined
    ? { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    : { x: box.x + inset, y: box.y + inset };
}

/**
 * A real click, which jsdom cannot make: it needs layout and hit-testing to show whether the
 * title link's layer or a control painted above it receives the pointer.
 */
async function clickAt(page: Page, point: { x: number; y: number }) {
  await page.mouse.click(point.x, point.y);
}

test.describe("Coming up row link @optin", () => {
  test.beforeEach(async ({ page }) => {
    test.skip(!e2eEnabled, skipReason);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const res = await page.goto("/dev/coming-up?only=consign");
    expect(res?.ok(), "the fixture page is served").toBeTruthy();
  });

  // The second row is the plain one; the first offers Consign a work.
  const ROW = "[data-coming-up-row] >> nth=1";

  const TARGETS: { name: string; point: (page: Page) => Promise<{ x: number; y: number }> }[] = [
    { name: "the date", point: (p) => pointOf(p, `${ROW} >> text=Tue · 18:00 GMT`) },
    { name: "the meta text", point: (p) => pointOf(p, `${ROW} >> text=In the room, London`) },
    { name: "the row padding", point: (p) => pointOf(p, ROW, 6) },
    { name: "the title", point: (p) => pointOf(p, `${ROW} >> a`) },
  ];

  for (const target of TARGETS) {
    test(`a click on ${target.name} opens the sale`, async ({ page }) => {
      await clickAt(page, await target.point(page));
      await expect(page).toHaveURL(new RegExp(`${SALE}$`), { timeout: NAVIGATION_TIMEOUT });
    });
  }

  test("a click on a lot picture in the strip opens the sale", async ({ page }) => {
    await page.goto("/dev/coming-up?only=2");
    await clickAt(
      page,
      await pointOf(page, "[data-coming-up-row] >> nth=0 >> [data-lot-preview-thumb]"),
    );
    await expect(page).toHaveURL(/\/sales\/fixture-sale-1$/, { timeout: NAVIGATION_TIMEOUT });
  });

  test("Consign a work opens the consign page, not the sale", async ({ page }) => {
    await page
      .locator("[data-coming-up-row] >> nth=0")
      .getByRole("link", { name: /Consign/ })
      .click();
    await page.waitForURL(/\/sell/, { timeout: NAVIGATION_TIMEOUT });
    expect(page.url()).not.toContain("/sales/fixture-sale");
  });

  test("Remind me, signed out, leads to sign in and does not open the sale", async ({ page }) => {
    const login = page.waitForRequest(/\/api\/auth\/login/);
    await page.locator(`${ROW} >> text=Remind me`).click();
    const request = new URL((await login).url());
    expect(request.searchParams.get("next")).toBe(SALE);
    expect(request.pathname).not.toBe(SALE);
  });

  test("Remind me, signed in, is a button that does not open the sale", async ({ page }) => {
    await page.goto("/dev/coming-up?only=consign&signedIn=1");
    const remind = page.locator("[data-coming-up-row] >> nth=1").getByRole("button", {
      name: /Remind me/,
    });
    await remind.click();
    await page.waitForTimeout(500);
    expect(new URL(page.url()).pathname).toBe("/dev/coming-up");
  });
});
