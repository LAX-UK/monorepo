import { type Page, expect, test } from "@playwright/test";

const e2eEnabled = process.env.PLAYWRIGHT_E2E === "1";
const skipReason =
  "Set PLAYWRIGHT_E2E=1 and serve apps/web (next dev, or a production build started with " +
  "COVER_FIXTURE_REVIEW=1, which answers 404 on /dev/work-card without it).";

const PAGE = "/dev/work-card";
const OPENED = /\/dev\/work-card\?opened=lot$/;
const CARD = "[data-testid='lot-card']";
/** A development server compiles the page on the first visit. */
const NAVIGATION_TIMEOUT = 30_000;

type Point = { x: number; y: number };

async function boxOf(page: Page, selector: string) {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) throw new Error(`${selector} has no box`);
  return box;
}

const centre = async (page: Page, selector: string): Promise<Point> => {
  const box = await boxOf(page, selector);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/**
 * Real clicks, which jsdom cannot make: they need layout and hit-testing to show whether the
 * title link's layer, or a control raised above it, receives the pointer.
 */
test.describe("Bid lot card link @optin", () => {
  test.beforeEach(async ({ page }) => {
    test.skip(!e2eEnabled, skipReason);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const res = await page.goto(PAGE);
    expect(res?.ok(), "the fixture page is served").toBeTruthy();
  });

  const TARGETS: { name: string; point: (page: Page) => Promise<Point> }[] = [
    { name: "the picture", point: (p) => centre(p, `${CARD} [data-testid='lot-card-media']`) },
    { name: "the estimate", point: (p) => centre(p, `${CARD} >> text=£4,000`) },
    { name: "the artist line", point: (p) => centre(p, `${CARD} >> text=A. Painter`) },
    {
      // Clear of every child: just inside the card's bottom-right corner.
      name: "the card padding",
      point: async (p) => {
        const box = await boxOf(p, CARD);
        return { x: box.x + box.width - 3, y: box.y + box.height - 3 };
      },
    },
    { name: "the title", point: (p) => centre(p, `${CARD} a[data-card-link]`) },
  ];

  for (const target of TARGETS) {
    test(`a click on ${target.name} opens the lot`, async ({ page }) => {
      const point = await target.point(page);
      await page.mouse.click(point.x, point.y);
      await expect(page).toHaveURL(OPENED, { timeout: NAVIGATION_TIMEOUT });
    });
  }

  test("the card has one link to the lot and no hidden picture link", async ({ page }) => {
    await expect(page.locator(`${CARD} a[data-card-link]`)).toHaveCount(1);
    await expect(
      page.locator(`${CARD} a[aria-hidden='true'], ${CARD} a[tabindex='-1']`),
    ).toHaveCount(0);
  });

  test("the heart has its own job: a click on it does not open the lot", async ({ page }) => {
    const heart = page.getByRole("button", { name: /watch Flow Field/i });
    const point = await centre(page, `${CARD} .lot-card-save button`);
    // The heart is the topmost thing at its own centre, above the link's layer.
    expect(
      await heart.evaluate((el, p) => el.contains(document.elementFromPoint(p.x, p.y)), point),
    ).toBe(true);
    await page.mouse.click(point.x, point.y);
    await page.waitForTimeout(500);
    expect(page.url()).not.toMatch(OPENED);
  });

  test("keyboard focus draws one ring around the whole card", async ({ page }) => {
    await page.locator(`${CARD} a[data-card-link]`).focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    const outline = await page.locator(CARD).evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(outline).toBe("solid");
  });
});
