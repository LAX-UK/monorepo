import { describe, expect, it } from "vitest";
import { type DragSummary, classifySwipe, dragAxis, isDoubleTap, isTap } from "./gesture-rules.js";
import { VIEWER_KEYMAP, loopIndex, resolveViewerKey } from "./viewer-keymap.js";

const touch = (dx: number, dy: number, duration = 300): DragSummary => ({
  dx,
  dy,
  duration,
  pointerType: "touch",
});

describe("tap and axis", () => {
  it("counts a small movement as a tap", () => {
    expect(isTap({ dx: 3, dy: 4 })).toBe(true);
    expect(isTap({ dx: 12, dy: 0 })).toBe(false);
  });

  it("names the leading axis, and none for a diagonal", () => {
    expect(dragAxis({ dx: 100, dy: 10 })).toBe("x");
    expect(dragAxis({ dx: 5, dy: -100 })).toBe("y");
    expect(dragAxis({ dx: 60, dy: 60 })).toBeNull();
  });
});

describe("classifySwipe on a fitted picture", () => {
  it("swiping left shows the next picture, right the previous", () => {
    expect(classifySwipe(touch(-120, 5), false)).toBe("next");
    expect(classifySwipe(touch(120, -5), false)).toBe("previous");
  });

  it("accepts a short, fast flick", () => {
    expect(classifySwipe(touch(-30, 0, 40), false)).toBe("next");
    expect(classifySwipe(touch(-30, 0, 400), false)).toBe("none");
  });

  it("ignores a short slow drag", () => {
    expect(classifySwipe(touch(-30, 4), false)).toBe("none");
  });

  it("closes on a long swipe down, not up", () => {
    expect(classifySwipe(touch(4, 140), false)).toBe("close");
    expect(classifySwipe(touch(4, 40), false)).toBe("none");
    expect(classifySwipe(touch(4, -140), false)).toBe("none");
  });

  it("does nothing for a mouse drag", () => {
    const mouse = (dx: number, dy: number): DragSummary => ({
      dx,
      dy,
      duration: 200,
      pointerType: "mouse",
    });
    expect(classifySwipe(mouse(-200, 0), false)).toBe("none");
    expect(classifySwipe(mouse(0, 200), false)).toBe("none");
  });

  it("never swipes a zoomed picture: it pans", () => {
    expect(classifySwipe(touch(-200, 0), true)).toBe("none");
    expect(classifySwipe(touch(0, 200), true)).toBe("none");
  });
});

describe("isDoubleTap", () => {
  const tap = (x: number, y: number, at: number) => ({ x, y, at });

  it("needs a first tap", () => {
    expect(isDoubleTap(null, tap(0, 0, 100))).toBe(false);
  });

  it("accepts two close taps in time and place", () => {
    expect(isDoubleTap(tap(10, 10, 100), tap(20, 12, 320))).toBe(true);
  });

  it("rejects slow or distant second taps", () => {
    expect(isDoubleTap(tap(10, 10, 100), tap(20, 12, 600))).toBe(false);
    expect(isDoubleTap(tap(10, 10, 100), tap(200, 12, 200))).toBe(false);
  });
});

describe("the key table", () => {
  it("arrows change the picture while fitted and pan while zoomed", () => {
    expect(resolveViewerKey("ArrowLeft", false)).toEqual({ type: "previous" });
    expect(resolveViewerKey("ArrowRight", false)).toEqual({ type: "next" });
    expect(resolveViewerKey("ArrowLeft", true)).toEqual({ type: "pan", x: -1, y: 0 });
    expect(resolveViewerKey("ArrowDown", true)).toEqual({ type: "pan", x: 0, y: 1 });
  });

  it("up and down do nothing while fitted", () => {
    expect(resolveViewerKey("ArrowUp", false)).toBeNull();
    expect(resolveViewerKey("ArrowDown", false)).toBeNull();
  });

  it("zooms, fits, and jumps to the ends in both states", () => {
    for (const zoomed of [false, true]) {
      expect(resolveViewerKey("+", zoomed)).toEqual({ type: "zoom-in" });
      expect(resolveViewerKey("=", zoomed)).toEqual({ type: "zoom-in" });
      expect(resolveViewerKey("-", zoomed)).toEqual({ type: "zoom-out" });
      expect(resolveViewerKey("0", zoomed)).toEqual({ type: "fit" });
      expect(resolveViewerKey("Home", zoomed)).toEqual({ type: "first" });
      expect(resolveViewerKey("End", zoomed)).toEqual({ type: "last" });
    }
  });

  it("leaves Escape to the dialog", () => {
    expect(VIEWER_KEYMAP.Escape).toBeUndefined();
    expect(resolveViewerKey("Escape", false)).toBeNull();
    expect(resolveViewerKey("Escape", true)).toBeNull();
  });
});

describe("loopIndex", () => {
  it("loops at both ends", () => {
    expect(loopIndex(4, 5, 1)).toBe(0);
    expect(loopIndex(0, 5, -1)).toBe(4);
    expect(loopIndex(2, 5, 1)).toBe(3);
  });

  it("stays put with one picture", () => {
    expect(loopIndex(0, 1, 1)).toBe(0);
    expect(loopIndex(0, 0, 1)).toBe(0);
  });
});
