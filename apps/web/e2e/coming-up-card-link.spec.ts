import { type Page, expect, test } from "@playwright/test";

const e2eEnabled = process.env.PLAYWRIGHT_E2E === "1";
const skipReason =
  "Set PLAYWRIGHT_E2E=1 and serve apps/web with COVER_FIXTURE_REVIEW=1 (a production build " +
  "answers 404 on /dev/coming-up without it).";

const SALE = "/sales/fixture-sale-1";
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

test.describe("Coming up card link @optin", () => {
  test.beforeEach(async ({ page }) => {
    test.skip(!e2eEnabled, skipReason);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const res = await page.goto("/dev/coming-up?only=preview-consign");
    expect(res?.ok(), "the fixture page is served").toBeTruthy();
  });

  const FIRST = "[data-sale-card] >> nth=0";

  const TARGETS: { name: string; point: (page: Page) => Promise<{ x: number; y: number }> }[] = [
    { name: "the Preview button", point: (p) => pointOf(p, `${FIRST} >> text=Preview`) },
    { name: "the cover", point: (p) => pointOf(p, `${FIRST} >> .lax-card-media`) },
    { name: "the meta text", point: (p) => pointOf(p, `${FIRST} >> text=In the room, London`) },
    // Inside the text column, clear of every child.
    { name: "the card padding", point: (p) => pointOf(p, `${FIRST} >> div.p-5`, 6) },
    { name: "the title", point: (p) => pointOf(p, `${FIRST} >> a`) },
  ];

  for (const target of TARGETS) {
    test(`a click on ${target.name} opens the sale`, async ({ page }) => {
      await clickAt(page, await target.point(page));
      await expect(page).toHaveURL(new RegExp(`${SALE}$`), { timeout: NAVIGATION_TIMEOUT });
    });
  }

  test("a middle-click on the Preview button opens the sale in a new tab", async ({
    page,
    context,
  }) => {
    const point = await pointOf(page, `${FIRST} >> text=Preview`);
    const popup = context.waitForEvent("page");
    await page.mouse.click(point.x, point.y, { button: "middle" });
    const tab = await popup;
    await tab.waitForURL(new RegExp(`${SALE}$`), { timeout: NAVIGATION_TIMEOUT });
    expect(page.url()).toContain("/dev/coming-up");
  });

  test("Preview is as tall as Remind me beside it", async ({ page }) => {
    const cue = await page.locator(`${FIRST} >> text=Preview`).boundingBox();
    const remind = await page.locator(`${FIRST} >> text=Remind me`).boundingBox();
    expect(cue?.height).toBe(remind?.height);
  });

  test("Consign a work opens the consign page, not the sale", async ({ page }) => {
    await page
      .locator("[data-sale-card] >> nth=1")
      .getByRole("link", { name: /Consign/ })
      .click();
    await page.waitForURL(/\/sell/, { timeout: NAVIGATION_TIMEOUT });
    expect(page.url()).not.toContain("/sales/fixture-sale");
  });

  test("Remind me, signed out, leads to sign in and does not open the sale", async ({ page }) => {
    const login = page.waitForRequest(/\/api\/auth\/login/);
    await page.locator(`${FIRST} >> text=Remind me`).click();
    const request = new URL((await login).url());
    expect(request.searchParams.get("next")).toBe(SALE);
    expect(request.pathname).not.toBe(SALE);
  });

  test("Remind me, signed in, is a button that does not open the sale", async ({ page }) => {
    await page.goto("/dev/coming-up?only=preview-consign&signedIn=1");
    const remind = page.locator("[data-sale-card] >> nth=0").getByRole("button", {
      name: /Remind me/,
    });
    await remind.click();
    await page.waitForTimeout(500);
    expect(new URL(page.url()).pathname).toBe("/dev/coming-up");
  });
});
