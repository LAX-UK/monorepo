import { atgSalePill, withAtgPhaseHero } from "@/lib/catalog/atg-sale-pill";
import { describe, expect, it } from "vitest";

describe("atgSalePill", () => {
  it("says Closing now with a dot, and Bidding closed without one", () => {
    expect(atgSalePill("closing")).toEqual({ label: "Closing now", dot: true });
    expect(atgSalePill("finished")).toEqual({ label: "Bidding closed", dot: false });
  });

  it("leaves every other phase to the sale's own status", () => {
    for (const phase of ["before", "live", "ended", null] as const) {
      expect(atgSalePill(phase)).toBeNull();
    }
  });
});

describe("withAtgPhaseHero", () => {
  const hero = { isLive: true, endTime: "2026-12-13T19:00:00Z", itemsLabel: "151 lots" };

  it("swaps Live and the closing clock for the phase pill, keeping the rest", () => {
    expect(withAtgPhaseHero(hero, "closing")).toEqual({
      isLive: false,
      endTime: null,
      itemsLabel: "151 lots",
      statusPill: { label: "Closing now", dot: true },
    });
  });

  it("leaves the hero alone in other phases", () => {
    expect(withAtgPhaseHero(hero, "live")).toBe(hero);
  });
});
