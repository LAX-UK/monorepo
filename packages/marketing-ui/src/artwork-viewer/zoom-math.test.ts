import { describe, expect, it } from "vitest";
import {
  DOUBLE_TAP_ZOOM,
  FIT_VIEW,
  MAX_ZOOM,
  type ViewerLayout,
  clamp,
  clampView,
  distance,
  fitWithin,
  isZoomed,
  maxScale,
  midpoint,
  panBounds,
  panBy,
  stepScale,
  toStagePoint,
  toggleScale,
  zoomAt,
} from "./zoom-math.js";

/** A 1000x800 stage with a 600x400 picture resting at its centre. */
const CENTRED: ViewerLayout = {
  stage: { width: 1000, height: 800 },
  rest: { x: 0, y: 0 },
  fit: { width: 600, height: 400 },
};
const LIMITS = { min: 1, max: MAX_ZOOM };

describe("clamp, distance and midpoint", () => {
  it("holds a value inside its range", () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(clamp(2, 0, 3)).toBe(2);
  });

  it("measures two fingers", () => {
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
    expect(midpoint({ x: 0, y: 10 }, { x: 10, y: 30 })).toEqual({ x: 5, y: 20 });
  });

  it("treats a scale next to 1 as fitted", () => {
    expect(isZoomed(1)).toBe(false);
    expect(isZoomed(1.0005)).toBe(false);
    expect(isZoomed(1.01)).toBe(true);
  });
});

describe("fitWithin", () => {
  it("fits a landscape picture to the width", () => {
    expect(fitWithin({ width: 800, height: 600 }, { width: 4000, height: 2000 })).toEqual({
      width: 800,
      height: 400,
    });
  });

  it("fits a portrait picture to the height, never cropping", () => {
    expect(fitWithin({ width: 800, height: 600 }, { width: 1000, height: 2000 })).toEqual({
      width: 300,
      height: 600,
    });
  });

  it("falls back to the box when the picture's shape is unknown", () => {
    expect(fitWithin({ width: 800, height: 600 }, { width: 0, height: 0 })).toEqual({
      width: 800,
      height: 600,
    });
  });
});

describe("maxScale", () => {
  it("allows 3x for a large file", () => {
    expect(maxScale(600, 4000)).toBe(MAX_ZOOM);
  });

  it("allows less for a small file, so its pixels never show blurred", () => {
    expect(maxScale(600, 900)).toBe(1.5);
  });

  it("never goes below fitted", () => {
    expect(maxScale(600, 400)).toBe(1);
  });

  it("is 3x when the width is not known", () => {
    expect(maxScale(600, undefined)).toBe(MAX_ZOOM);
  });
});

describe("panBounds and clampView", () => {
  it("does not pan a picture that fits inside the stage", () => {
    expect(panBounds(CENTRED, 1)).toEqual({ x: [0, 0], y: [0, 0] });
    expect(clampView(CENTRED, { scale: 1, x: 50, y: -30 })).toEqual({ scale: 1, x: 0, y: 0 });
  });

  it("stops the pan at the picture's edges", () => {
    // 3x: 1800 x 1200 on a 1000 x 800 stage leaves 400 and 200 of slack on each side.
    expect(panBounds(CENTRED, 3)).toEqual({ x: [-400, 400], y: [-200, 200] });
    expect(clampView(CENTRED, { scale: 3, x: 900, y: -900 })).toEqual({
      scale: 3,
      x: 400,
      y: -200,
    });
  });

  it("keeps the resting position reachable while a picture only just passes the stage", () => {
    const offset: ViewerLayout = {
      ...CENTRED,
      rest: { x: 0, y: -60 },
      fit: { width: 600, height: 700 },
    };
    // 1.2x makes the height 840: 20px of slack each side, with the picture resting 60px high.
    const bounds = panBounds(offset, 1.2);
    expect(bounds.y[0]).toBeLessThanOrEqual(0);
    expect(bounds.y[1]).toBeGreaterThanOrEqual(0);
  });
});

describe("zoomAt", () => {
  it("zooms about the centre without moving the picture", () => {
    const view = zoomAt(CENTRED, FIT_VIEW, 2, { x: 0, y: 0 }, LIMITS);
    expect(view).toEqual({ scale: 2, x: 0, y: 0 });
  });

  it("keeps the point under the fingers where it was", () => {
    const focal = { x: 100, y: 50 };
    const view = zoomAt(CENTRED, FIT_VIEW, 2.5, focal, LIMITS);
    // The picture point under the focal sat (100, 50) from the centre at scale 1. At 2.5x its
    // offset from the centre is 2.5 times as large, so the centre moves back by the difference.
    expect(view.scale).toBe(2.5);
    expect(view.x).toBeCloseTo(-150);
    expect(view.y).toBeCloseTo(-75);
  });

  it("holds the point steady on a second zoom from an already panned view", () => {
    const first = zoomAt(CENTRED, FIT_VIEW, 2, { x: 120, y: 40 }, LIMITS);
    const second = zoomAt(CENTRED, first, 3, { x: -80, y: 20 }, LIMITS);
    // Map the focal back to picture space with each view: it is the same picture point.
    const pictureAt = (
      view: { scale: number; x: number; y: number },
      p: { x: number; y: number },
    ) => ({
      x: (p.x - view.x) / view.scale,
      y: (p.y - view.y) / view.scale,
    });
    const before = pictureAt(first, { x: -80, y: 20 });
    const after = pictureAt(second, { x: -80, y: 20 });
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it("never passes the cap or the picture's edges", () => {
    const view = zoomAt(CENTRED, FIT_VIEW, 10, { x: 900, y: 900 }, LIMITS);
    expect(view.scale).toBe(MAX_ZOOM);
    expect(Math.abs(view.x)).toBeLessThanOrEqual(400);
    expect(Math.abs(view.y)).toBeLessThanOrEqual(200);
  });

  it("lets a pinch go below fitted when the limit allows it", () => {
    const view = zoomAt(CENTRED, FIT_VIEW, 0.7, { x: 10, y: 10 }, { min: 0.6, max: MAX_ZOOM });
    expect(view.scale).toBe(0.7);
  });
});

describe("panBy", () => {
  it("moves the view and stops at the edge", () => {
    const zoomed = { scale: 3, x: 390, y: 0 };
    expect(panBy(CENTRED, zoomed, 50, 20)).toEqual({ scale: 3, x: 400, y: 20 });
  });
});

describe("stepScale and toggleScale", () => {
  it("steps in by half again, up to the cap", () => {
    expect(stepScale(1, 1, 3)).toBe(1.5);
    expect(stepScale(2.5, 1, 3)).toBe(3);
  });

  it("steps out, landing on fitted when close to it", () => {
    expect(stepScale(3, -1, 3)).toBe(2);
    expect(stepScale(1.5, -1, 3)).toBe(1);
    expect(stepScale(1, -1, 3)).toBe(1);
  });

  it("toggles between fitted and 2.5x, or the cap when it is lower", () => {
    expect(toggleScale(1, 3)).toBe(DOUBLE_TAP_ZOOM);
    expect(toggleScale(1, 1.8)).toBe(1.8);
    expect(toggleScale(2, 3)).toBe(1);
  });
});

describe("toStagePoint", () => {
  it("measures from the stage's centre", () => {
    const rect = { left: 100, top: 50, width: 400, height: 300 };
    expect(toStagePoint({ x: 300, y: 200 }, rect)).toEqual({ x: 0, y: 0 });
    expect(toStagePoint({ x: 100, y: 50 }, rect)).toEqual({ x: -200, y: -150 });
  });
});
