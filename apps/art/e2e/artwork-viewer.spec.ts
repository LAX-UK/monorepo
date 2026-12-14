import AxeBuilder from "@axe-core/playwright";
import type { CDPSession, Locator, Page } from "@playwright/test";
import { expect, test } from "./helpers/test";

/**
 * The shared artwork viewer on its fixture page (`/dev/artwork-viewer`): the gestures that jsdom
 * cannot make (pinch, double-tap, swipe, pan to the edges), the pointer and keyboard paths, focus,
 * motion and accessibility. The page exists only in a build made with `LAX_FIXTURE_ROUTES=1`, and
 * is a 404 in a production build unless it is started with `CARD_FIXTURE_REVIEW=1`; the Art
 * browser gate sets both.
 *
 * Touch specs run in the phone project at 375 x 812; mouse and keyboard specs run in the desktop
 * project at 1440 x 900.
 */

const PAGE = "/dev/artwork-viewer";
const DIALOG = "role=dialog";
const LAYER = "[data-viewer-layer]";

type Point = { x: number; y: number };

const layer = (page: Page) => page.locator(LAYER);
const region = (page: Page) => page.getByRole("region");

/** Scenarios whose first slide is a picture that finishes loading (Zoom then becomes available). */
const LOADS = new Set(["fitted", "one"]);

async function openViewer(page: Page, scenario = "fitted") {
  const response = await page.goto(`${PAGE}?scenario=${scenario}&open=1`);
  test.skip(
    response?.status() === 404 && process.env.CARD_FIXTURE_REVIEW !== "1",
    "Serve apps/art with LAX_FIXTURE_ROUTES=1 (next dev, or a build started with CARD_FIXTURE_REVIEW=1).",
  );
  await expect(page.locator(DIALOG)).toBeVisible({ timeout: 30_000 });
  if (LOADS.has(scenario)) {
    await expect(page.getByRole("button", { name: "Zoom in" }).first()).toBeEnabled({
      timeout: 20_000,
    });
  }
}

/** Waits until the picture on show has loaded: only then does it zoom. */
async function zoomReady(page: Page) {
  await expect(page.getByRole("button", { name: /Zoom in|Fit to screen/ }).first()).toBeEnabled({
    timeout: 20_000,
  });
}

/**
 * Presses the page picture. The page is served before it is interactive, so the press is repeated
 * until the viewer answers (a press that lands before hydration does nothing).
 */
async function openFromPicture(page: Page) {
  const opener = page.getByTestId("page-picture-0");
  await opener.hover();
  await expect(async () => {
    await opener.click({ timeout: 3000 });
    await expect(page.locator(DIALOG)).toBeVisible({ timeout: 4000 });
  }).toPass({ timeout: 40_000 });
  return opener;
}

/** The layer's scale and its box on screen. */
async function layerState(page: Page) {
  return layer(page).evaluate((el) => {
    const matrix = new DOMMatrixReadOnly(getComputedStyle(el).transform);
    const box = el.getBoundingClientRect();
    return {
      scale: matrix.a,
      left: box.left,
      right: box.right,
      top: box.top,
      bottom: box.bottom,
      width: box.width,
    };
  });
}

async function scaleOf(page: Page) {
  return (await layerState(page)).scale;
}

async function stageBox(page: Page) {
  const box = await page.locator("[data-viewer-stage]").boundingBox();
  if (!box) throw new Error("the stage has no box");
  return box;
}

/** The visible box between the top and bottom chrome: a picture's edges reach it, no further. */
async function pictureBox(page: Page) {
  const box = await page.locator("[data-viewer-box]").boundingBox();
  if (!box) throw new Error("the picture box has no box");
  return box;
}

const centreOf = async (page: Page): Promise<Point> => {
  const box = await stageBox(page);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/** Waits for the layer to stop moving, so a transition's end is what is measured. */
async function settled(page: Page) {
  let last = await layerState(page);
  for (let i = 0; i < 20; i += 1) {
    await page.waitForTimeout(80);
    const now = await layerState(page);
    if (Math.abs(now.scale - last.scale) < 0.001 && Math.abs(now.left - last.left) < 0.5)
      return now;
    last = now;
  }
  return last;
}

/** A finger path through CDP: real touch events, as a device sends them. */
class Fingers {
  private constructor(private readonly cdp: CDPSession) {}

  static async on(page: Page) {
    return new Fingers(await page.context().newCDPSession(page));
  }

  private send(type: "touchStart" | "touchMove" | "touchEnd", points: Point[]) {
    return this.cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map((p, id) => ({ x: p.x, y: p.y, id })),
    });
  }

  /** Moves the fingers from `from` to `to` (one point each) in steps. */
  async drag(from: Point[], to: Point[], steps = 8) {
    await this.send("touchStart", from);
    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      await this.send(
        "touchMove",
        from.map((p, i) => ({
          x: p.x + ((to[i] as Point).x - p.x) * t,
          y: p.y + ((to[i] as Point).y - p.y) * t,
        })),
      );
    }
    await this.send("touchEnd", []);
  }
}

const apart = (centre: Point, half: number): Point[] => [
  { x: centre.x - half, y: centre.y },
  { x: centre.x + half, y: centre.y },
];

async function tap(page: Page, at: Point) {
  await page.touchscreen.tap(at.x, at.y);
}

async function doubleTap(page: Page, at: Point) {
  await tap(page, at);
  await tap(page, at);
}

test.describe("artwork viewer: touch @optin", () => {
  test.skip(({ isMobile }) => !isMobile, "Touch gestures run in the phone project.");
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

  test("pinch zooms at the midpoint of the two fingers, up to 3x", async ({ page }) => {
    await openViewer(page);
    await expect(page.locator("[data-viewer-picture]").first()).toBeVisible();
    await page.waitForTimeout(400);
    const centre = await centreOf(page);
    const midpoint = { x: centre.x + 40, y: centre.y };
    const before = await layerState(page);
    const under = (midpoint.x - before.left) / before.width;

    const fingers = await Fingers.on(page);
    await fingers.drag(apart(midpoint, 30), apart(midpoint, 60));
    const after = await settled(page);
    expect(after.scale).toBeGreaterThan(1.8);
    expect(after.scale).toBeLessThanOrEqual(3.001);
    // The picture point under the fingers stays under them.
    expect((midpoint.x - after.left) / after.width).toBeCloseTo(under, 1);

    await fingers.drag(apart(midpoint, 30), apart(midpoint, 140));
    expect((await settled(page)).scale).toBeCloseTo(3, 1);
  });

  test("a pinch below fitted springs back to fitted", async ({ page }) => {
    await openViewer(page);
    await page.waitForTimeout(400);
    const centre = await centreOf(page);
    const fingers = await Fingers.on(page);
    await fingers.drag(apart(centre, 120), apart(centre, 70));
    await expect.poll(() => scaleOf(page), { timeout: 3000 }).toBeCloseTo(1, 2);
  });

  test("double-tap zooms in at the tapped point, and again to fit", async ({ page }) => {
    await openViewer(page);
    await page.waitForTimeout(400);
    const centre = await centreOf(page);
    const point = { x: centre.x + 60, y: centre.y };
    const before = await layerState(page);
    const under = (point.x - before.left) / before.width;

    await doubleTap(page, point);
    const zoomed = await settled(page);
    expect(zoomed.scale).toBeCloseTo(2.5, 1);
    expect((point.x - zoomed.left) / zoomed.width).toBeCloseTo(under, 1);

    await doubleTap(page, point);
    expect((await settled(page)).scale).toBeCloseTo(1, 2);
  });

  test("swiping left and right changes the picture, and the picture loops", async ({ page }) => {
    await openViewer(page);
    await page.waitForTimeout(400);
    const centre = await centreOf(page);
    const fingers = await Fingers.on(page);
    await expect(region(page)).toHaveAccessibleName("Image 1 of 4");
    await fingers.drag([{ x: centre.x + 100, y: centre.y }], [{ x: centre.x - 100, y: centre.y }]);
    await expect(region(page)).toHaveAccessibleName("Image 2 of 4");
    await fingers.drag([{ x: centre.x - 100, y: centre.y }], [{ x: centre.x + 100, y: centre.y }]);
    await expect(region(page)).toHaveAccessibleName("Image 1 of 4");
    await fingers.drag([{ x: centre.x - 100, y: centre.y }], [{ x: centre.x + 100, y: centre.y }]);
    await expect(region(page)).toHaveAccessibleName("Image 4 of 4");
  });

  test("swiping down closes it", async ({ page }) => {
    await openViewer(page);
    await page.waitForTimeout(400);
    const centre = await centreOf(page);
    const fingers = await Fingers.on(page);
    await fingers.drag([{ x: centre.x, y: centre.y - 60 }], [{ x: centre.x, y: centre.y + 200 }]);
    await expect(page.locator(DIALOG)).toHaveCount(0);
  });

  test("a zoomed picture pans with a swipe and stops at its edges", async ({ page }) => {
    await openViewer(page);
    await page.waitForTimeout(400);
    const centre = await centreOf(page);
    await doubleTap(page, centre);
    expect((await settled(page)).scale).toBeCloseTo(2.5, 1);
    const box = await pictureBox(page);
    const fingers = await Fingers.on(page);

    // A swipe pans; it never changes the picture.
    await fingers.drag([{ x: centre.x + 120, y: centre.y }], [{ x: centre.x - 120, y: centre.y }]);
    await expect(region(page)).toHaveAccessibleName("Image 1 of 4");

    // Far past the edge: each picture edge stops at the box's, with no overshoot and no gap.
    for (let i = 0; i < 3; i += 1) {
      await fingers.drag(
        [{ x: centre.x + 150, y: centre.y }],
        [{ x: centre.x - 150, y: centre.y }],
      );
    }
    const left = await settled(page);
    expect(left.right).toBeGreaterThanOrEqual(box.x + box.width - 0.6);
    expect(left.right).toBeLessThanOrEqual(box.x + box.width + 0.6);
    for (let i = 0; i < 6; i += 1) {
      await fingers.drag(
        [{ x: centre.x - 150, y: centre.y }],
        [{ x: centre.x + 150, y: centre.y }],
      );
    }
    const right = await settled(page);
    expect(right.left).toBeLessThanOrEqual(box.x + 0.6);
    expect(right.left).toBeGreaterThanOrEqual(box.x - 0.6);

    // Up and down: the bottom edge can be brought to the box's bottom, and the top to its top.
    for (let i = 0; i < 6; i += 1) {
      await fingers.drag(
        [{ x: centre.x, y: centre.y + 100 }],
        [{ x: centre.x, y: centre.y - 100 }],
      );
    }
    const bottom = await settled(page);
    expect(bottom.bottom).toBeGreaterThanOrEqual(box.y + box.height - 0.6);
    expect(bottom.bottom).toBeLessThanOrEqual(box.y + box.height + 0.6);
    for (let i = 0; i < 8; i += 1) {
      await fingers.drag(
        [{ x: centre.x, y: centre.y - 100 }],
        [{ x: centre.x, y: centre.y + 100 }],
      );
    }
    const top = await settled(page);
    expect(top.top).toBeLessThanOrEqual(box.y + 0.6);
    expect(top.top).toBeGreaterThanOrEqual(box.y - 0.6);
  });

  test("a small picture zooms less than a large one", async ({ page }) => {
    await openViewer(page);
    await page.waitForTimeout(400);
    const centre = await centreOf(page);
    const fingers = await Fingers.on(page);
    await fingers.drag(apart(centre, 20), apart(centre, 150));
    const large = (await settled(page)).scale;
    expect(large).toBeCloseTo(3, 1);
    await page.getByRole("button", { name: "Image 2 of 4" }).click();
    await page.waitForTimeout(400);
    await fingers.drag(apart(centre, 20), apart(centre, 150));
    const small = (await settled(page)).scale;
    // 900px wide on a 375px stage: at most 900 / 375 times its fitted size.
    expect(small).toBeLessThan(2.5);
    expect(small).toBeGreaterThan(1.5);
  });

  test("while zoomed, one tap hides the chrome and the next brings it back", async ({ page }) => {
    await openViewer(page);
    await page.waitForTimeout(400);
    const centre = await centreOf(page);
    await doubleTap(page, centre);
    await settled(page);
    const chrome = page.locator("[data-viewer-chrome]");
    await expect(chrome).not.toHaveAttribute("data-hidden", "");
    await tap(page, centre);
    await expect(chrome).toHaveAttribute("data-hidden", "");
    await tap(page, centre);
    await expect(chrome).not.toHaveAttribute("data-hidden", "");
  });

  test("the phone layout has no side arrows, and the strip scrolls sideways", async ({ page }) => {
    await openViewer(page);
    await expect(page.getByRole("button", { name: "Previous image" })).toBeHidden();
    await expect(page.getByRole("button", { name: "Next image" })).toBeHidden();
    await expect(page.getByRole("list", { name: "Images" })).toBeVisible();
    const scrolls = await page
      .locator("[data-viewer-strip]")
      .evaluate((el) => getComputedStyle(el).overflowX);
    expect(scrolls).toBe("auto");
  });
});

test.describe("artwork viewer: mouse and keyboard @optin", () => {
  test.skip(({ isMobile }) => isMobile, "Pointer and keyboard specs run in the desktop project.");
  test.use({ viewport: { width: 1440, height: 900 } });

  test("opens from a page picture, grows from it, and gives focus back on Escape", async ({
    page,
  }) => {
    await page.goto(`${PAGE}?scenario=fitted`);
    const opener = await openFromPicture(page);
    await expect(page.locator("body")).toHaveAttribute("data-scroll-locked", /.*/);
    await expect(region(page)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.locator(DIALOG)).toHaveCount(0);
    await expect(opener).toBeFocused();
  });

  test("starts a view transition from the page picture, and none under reduced motion", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __transitions: number };
      w.__transitions = 0;
      const original = document.startViewTransition?.bind(document);
      if (original) {
        document.startViewTransition = ((update: () => void) => {
          w.__transitions += 1;
          return original(update);
        }) as typeof document.startViewTransition;
      }
    });
    await page.goto(`${PAGE}?scenario=fitted`);
    await openFromPicture(page);
    const supported = await page.evaluate(() => "startViewTransition" in document);
    const count = await page.evaluate(
      () => (window as unknown as { __transitions: number }).__transitions,
    );
    expect(count).toBe(supported ? 1 : 0);
    // The marker is gone once the transition has finished.
    await expect(page.locator("html")).not.toHaveAttribute("data-view-transition", /.+/);

    await page.keyboard.press("Escape");
    await expect(page.locator(DIALOG)).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.getByTestId("page-picture-0").click();
    await expect(page.locator(DIALOG)).toBeVisible();
    expect(
      await page.evaluate(() => (window as unknown as { __transitions: number }).__transitions),
    ).toBe(count);
  });

  test("tab order is Close, Zoom, the wall pill, Previous, Next, then the strip", async ({
    page,
  }) => {
    await openViewer(page);
    await expect(region(page)).toBeFocused();
    const names: string[] = [];
    const hasFullscreen = await page.evaluate(() => document.fullscreenEnabled);
    for (let i = 0; i < (hasFullscreen ? 7 : 6); i += 1) {
      await page.keyboard.press("Tab");
      names.push(
        await page.evaluate(
          () =>
            document.activeElement?.getAttribute("aria-label") ??
            document.activeElement?.textContent ??
            "",
        ),
      );
    }
    expect(names).toEqual([
      "Close",
      "Zoom in",
      "See it on a wall",
      ...(hasFullscreen ? ["Full screen"] : []),
      "Previous image",
      "Next image",
      "Image 1 of 4",
    ]);
  });

  test("the keys: arrows, Home, End, + - 0, and the arrows pan once zoomed", async ({ page }) => {
    await openViewer(page);
    await page.waitForTimeout(400);
    await page.keyboard.press("ArrowRight");
    await expect(region(page)).toHaveAccessibleName("Image 2 of 4");
    await page.keyboard.press("End");
    await expect(region(page)).toHaveAccessibleName("Image 4 of 4");
    await page.keyboard.press("Home");
    await expect(region(page)).toHaveAccessibleName("Image 1 of 4");
    await page.keyboard.press("ArrowLeft");
    await expect(region(page)).toHaveAccessibleName("Image 4 of 4");
    await page.keyboard.press("Home");
    await zoomReady(page);

    await page.keyboard.press("+");
    expect((await settled(page)).scale).toBeCloseTo(1.5, 1);
    await page.keyboard.press("+");
    expect((await settled(page)).scale).toBeCloseTo(2.25, 1);
    await page.keyboard.press("-");
    expect((await settled(page)).scale).toBeCloseTo(1.5, 1);
    await page.keyboard.press("+");
    await page.keyboard.press("+");
    const before = await settled(page);
    await page.keyboard.press("ArrowLeft");
    const panned = await settled(page);
    await expect(region(page)).toHaveAccessibleName("Image 1 of 4");
    expect(panned.left - before.left).toBeGreaterThan(50);
    await page.keyboard.press("0");
    expect((await settled(page)).scale).toBeCloseTo(1, 2);
  });

  test("double-click zooms at the point, drag pans, a drag does nothing while fitted", async ({
    page,
  }) => {
    await openViewer(page);
    await page.waitForTimeout(400);
    const centre = await centreOf(page);
    await page.mouse.move(centre.x, centre.y);
    await page.mouse.down();
    await page.mouse.move(centre.x - 200, centre.y, { steps: 6 });
    await page.mouse.up();
    expect((await settled(page)).scale).toBeCloseTo(1, 2);
    await expect(region(page)).toHaveAccessibleName("Image 1 of 4");

    await page.mouse.dblclick(centre.x + 80, centre.y);
    const zoomed = await settled(page);
    expect(zoomed.scale).toBeCloseTo(2.5, 1);
    await page.mouse.move(centre.x, centre.y);
    await page.mouse.down();
    await page.mouse.move(centre.x - 250, centre.y - 60, { steps: 8 });
    await page.mouse.up();
    const panned = await settled(page);
    expect(panned.left).toBeLessThan(zoomed.left - 50);
    await expect(page.locator(DIALOG)).toBeVisible();

    await page.mouse.dblclick(centre.x, centre.y);
    expect((await settled(page)).scale).toBeCloseTo(1, 2);
  });

  test("a trackpad pinch (ctrl + wheel) zooms at the cursor", async ({ page }) => {
    await openViewer(page);
    await page.waitForTimeout(400);
    const centre = await centreOf(page);
    await page.mouse.move(centre.x + 50, centre.y);
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -300);
    await page.keyboard.up("Control");
    const zoomed = await settled(page);
    expect(zoomed.scale).toBeGreaterThan(1.5);
    await expect(page.locator(DIALOG)).toBeVisible();
  });

  test("the zoom button does what double-tap does, and is labelled for its next move", async ({
    page,
  }) => {
    await openViewer(page);
    await page.waitForTimeout(400);
    const zoom = page.getByRole("button", { name: "Zoom in" });
    await zoom.click();
    expect((await settled(page)).scale).toBeCloseTo(2.5, 1);
    await page.getByRole("button", { name: "Fit to screen" }).click();
    expect((await settled(page)).scale).toBeCloseTo(1, 2);
  });

  test("swaps in the original file once zoomed past fitted", async ({ page }) => {
    await openViewer(page);
    await expect(page.locator("[data-viewer-original]")).toHaveCount(0);
    await page.getByRole("button", { name: "Zoom in" }).click();
    await expect(page.locator("[data-viewer-original]")).toHaveCount(1);
  });

  test("a click on the page colour closes it; a click on the picture does not", async ({
    page,
  }) => {
    await openViewer(page);
    await page.waitForTimeout(400);
    const centre = await centreOf(page);
    await page.mouse.click(centre.x, centre.y);
    // Longer than the 140ms exit fade, so a close would show.
    await page.waitForTimeout(500);
    await expect(page.locator(DIALOG)).toBeVisible();
    await page.mouse.click(30, 250);
    await expect(page.locator(DIALOG)).toHaveCount(0);
  });

  test("a click that ends a drag does not close it", async ({ page }) => {
    await openViewer(page);
    await page.waitForTimeout(400);
    await page.mouse.move(30, 250);
    await page.mouse.down();
    await page.mouse.move(400, 250, { steps: 6 });
    await page.mouse.up();
    await expect(page.locator(DIALOG)).toBeVisible();
  });

  test("Escape closes it even while zoomed", async ({ page }) => {
    await openViewer(page);
    await page.waitForTimeout(400);
    await page.keyboard.press("+");
    await settled(page);
    await page.keyboard.press("Escape");
    await expect(page.locator(DIALOG)).toHaveCount(0);
  });

  test("the strip is one tab stop with its own arrow keys", async ({ page }) => {
    await openViewer(page);
    await page.getByRole("button", { name: "Image 1 of 4" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("button", { name: "Image 2 of 4" })).toBeFocused();
    await expect(region(page)).toHaveAccessibleName("Image 1 of 4");
    await page.keyboard.press("Enter");
    await expect(region(page)).toHaveAccessibleName("Image 2 of 4");
    await expect(page.getByRole("button", { name: "Image 2 of 4" })).toHaveAttribute(
      "aria-current",
      "true",
    );
  });

  test("announces each change in a polite live region", async ({ page }) => {
    await openViewer(page);
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("status")).toContainText(
      "Image 2 of 4. Evening sky over the Thames, a portrait detail.",
    );
    await zoomReady(page);
    await page.keyboard.press("+");
    await expect(page.getByRole("status")).toContainText(
      "Zoomed in. Drag or use the arrow keys to look around.",
    );
    await page.keyboard.press("0");
    await expect(page.getByRole("status")).toContainText("Fitted to screen.");
  });

  test("desktop chrome: count, arrows at the edges and the wall pill left of Zoom", async ({
    page,
  }) => {
    await openViewer(page);
    await expect(page.getByText("1 of 4")).toBeVisible();
    const close = await page.getByRole("button", { name: "Close" }).boundingBox();
    const zoom = await page.getByRole("button", { name: "Zoom in" }).boundingBox();
    const wall = await page.getByRole("button", { name: "See it on a wall" }).boundingBox();
    expect(close && zoom && wall).toBeTruthy();
    if (!close || !zoom || !wall) return;
    expect(close.width).toBe(44);
    expect(zoom.width).toBe(44);
    expect(close.x).toBeGreaterThan(zoom.x);
    expect(zoom.x).toBeGreaterThan(wall.x);
    const previous = await page.getByRole("button", { name: "Previous image" }).boundingBox();
    expect(previous?.x).toBeLessThan(100);
  });

  test("none of the viewer's code is requested until a picture shows intent", async ({ page }) => {
    const viewerScripts: string[] = [];
    page.on("response", async (response) => {
      if (response.request().resourceType() !== "script") return;
      const body = await response.text().catch(() => "");
      if (body.includes("data-viewer-stage")) viewerScripts.push(response.url());
    });
    const response = await page.goto(`${PAGE}?scenario=fitted`);
    test.skip(response?.status() === 404, "Serve the page with the fixture gate open.");
    const picture = page.getByTestId("page-picture-0");
    await expect(picture).toBeVisible();
    await page.waitForTimeout(1500);
    expect(viewerScripts).toEqual([]);
    await picture.hover();
    await expect.poll(() => viewerScripts.length, { timeout: 30_000 }).toBeGreaterThan(0);
  });

  test("while zoomed, a small map outlines the part in view", async ({ page }) => {
    await openViewer(page);
    await zoomReady(page);
    await expect(page.locator("[data-viewer-map]")).toHaveCount(0);
    await page.keyboard.press("+");
    const map = page.locator("[data-viewer-map]");
    await expect(map).toBeVisible();
    const outline = page.locator("[data-viewer-map-outline]");
    const whole = await map.locator("img").boundingBox();
    const part = await outline.boundingBox();
    expect(whole && part).toBeTruthy();
    if (!whole || !part) return;
    expect(part.width).toBeLessThan(whole.width);
    expect(part.x).toBeGreaterThanOrEqual(whole.x - 1);
    await page.keyboard.press("0");
    await expect(map).toHaveCount(0);
  });

  test("full screen is a button on the top row where the browser allows it", async ({ page }) => {
    await openViewer(page);
    test.skip(
      !(await page.evaluate(() => document.fullscreenEnabled)),
      "This browser does not allow full screen.",
    );
    await page.getByRole("button", { name: "Full screen" }).click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
    await expect(page.getByRole("button", { name: "Exit full screen" })).toBeVisible();
    await page.getByRole("button", { name: "Exit full screen" }).click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
  });

  test("the stage shows a focus ring when focus lands there by keyboard", async ({ page }) => {
    await openViewer(page);
    await page.keyboard.press("Tab");
    await region(page).evaluate((el) => el.focus());
    await expect(region(page)).toBeFocused();
    const outline = await region(page).evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(outline).not.toBe("none");
  });

  test("the stage is the page colour, fully opaque", async ({ page }) => {
    await openViewer(page);
    const [stage, canvas] = await page.evaluate(() => {
      const dialog = document.querySelector("[role=dialog]") as HTMLElement;
      const probe = document.createElement("div");
      probe.style.backgroundColor = "var(--lax-canvas)";
      document.body.append(probe);
      const colour = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return [getComputedStyle(dialog).backgroundColor, colour];
    });
    expect(stage).toBe(canvas);
    expect(stage).toMatch(/^rgb\(/);
  });
});

async function expectNoViolations(page: Page, scope: Locator) {
  await expect(scope).toBeVisible();
  const results = await new AxeBuilder({ page })
    .include("[role=dialog]")
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(results.violations.map((v) => `${v.id} (${v.nodes.length}): ${v.help}`)).toEqual([]);
}

test.describe("artwork viewer: states and accessibility @optin", () => {
  test("loading shows the blurred preview", async ({ page }) => {
    await openViewer(page, "loading");
    await expect(page.locator('[data-viewer-ground="blur"]')).toBeVisible();
  });

  test("a picture that fails says so and offers to try again", async ({ page }) => {
    await openViewer(page, "failed");
    await expect(page.getByText("This picture could not load.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(page.locator("img[data-viewer-picture]")).toHaveCount(0);
  });

  test("offline says so", async ({ page, context }) => {
    const chunk = page.waitForResponse(
      async (response) =>
        response.request().resourceType() === "script" &&
        (await response.text().catch(() => "")).includes("data-viewer-stage"),
      { timeout: 60_000 },
    );
    await page.goto(`${PAGE}?scenario=fitted`);
    const opener = page.getByTestId("page-picture-0");
    // The viewer's chunk is fetched on intent: wait for it to arrive before the network goes.
    await expect(async () => {
      await page.mouse.move(0, 0);
      await opener.hover();
      await Promise.race([chunk, page.waitForTimeout(1500).then(() => Promise.reject())]);
    }).toPass({ timeout: 60_000 });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    await context.setOffline(true);
    await opener.click();
    await expect(
      page.getByText("You're offline. The picture will load when you're back online."),
    ).toBeVisible({ timeout: 15_000 });
    await context.setOffline(false);
  });

  test("one picture has no count, arrows or strip", async ({ page }) => {
    await openViewer(page, "one");
    await expect(page.getByText(/ of /)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Previous image" })).toHaveCount(0);
    await expect(page.getByRole("list", { name: "Images" })).toHaveCount(0);
  });

  test("a video plays with native controls and cannot zoom", async ({ page }) => {
    await openViewer(page, "video");
    const video = page.locator("video");
    await expect(video).toHaveAttribute("controls", "");
    await expect(video).toHaveAttribute("playsinline", "");
    await expect(page.getByRole("button", { name: "Zoom in" })).toHaveCount(0);
    await expect(page.getByText("The studio, 2019")).toBeVisible();
  });

  for (const scenario of ["fitted", "failed", "one", "video"]) {
    for (const scheme of ["light", "dark"] as const) {
      test(`has no axe violations: ${scenario}, ${scheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await openViewer(page, scenario);
        await page.waitForTimeout(600);
        await expectNoViolations(page, page.locator(DIALOG));
      });
    }
  }
});
