import { atgSaleBarPill, atgSalePill, withAtgPhaseHero } from "@/lib/catalog/atg-sale-pill";
import { describe, expect, it } from "vitest";

describe("atgSalePill", () => {
  it("is neutral in every phase it sets: Live with a dot, Closing now with a dot, Bidding closed plain", () => {
    expect(atgSalePill("live")).toEqual({ label: "Live on LAX Auctions", dot: true });
    expect(atgSalePill("closing")).toEqual({ label: "Closing now", dot: true });
    expect(atgSalePill("finished")).toEqual({ label: "Bidding closed", dot: false });
  });

  it("leaves before and ended to the sale's own status", () => {
    for (const phase of ["before", "ended", null] as const) {
      expect(atgSalePill(phase)).toBeNull();
    }
  });
});

describe("withAtgPhaseHero", () => {
  const hero = {
    isLive: true,
    startTime: "2026-11-29T18:00:00Z",
    endTime: "2026-12-13T19:00:00Z",
    registrationClosesShort: "1 day",
    biddingStartsShort: "2 days",
    leftColumnLabel: "Preview opens" as const,
    rightColumnLabel: "Bidding starts" as const,
    liveLotsCount: 3,
    itemsLabel: "3 lots",
  };
  const bare = {
    isLive: false,
    startTime: null,
    endTime: null,
    registrationClosesShort: null,
    biddingStartsShort: null,
    leftColumnLabel: null,
    rightColumnLabel: null,
    itemsLabel: "3 lots",
  };

  it("removes every LAX clock and the live-lot count in each ATG phase, keeping the rest", () => {
    for (const phase of ["before", "live", "closing", "finished", "ended"] as const) {
      const out = withAtgPhaseHero(hero, phase);
      expect(out).toMatchObject(bare);
      expect(out).not.toHaveProperty("liveLotsCount");
    }
  });

  it("adds the phase pill while open, closing or finished, and none before or after", () => {
    expect(withAtgPhaseHero(hero, "live").statusPill).toEqual({
      label: "Live on LAX Auctions",
      dot: true,
    });
    expect(withAtgPhaseHero(hero, "before")).not.toHaveProperty("statusPill");
    expect(withAtgPhaseHero(hero, "ended")).not.toHaveProperty("statusPill");
  });

  it("leaves a sale LAX runs alone", () => {
    expect(withAtgPhaseHero(hero, null)).toBe(hero);
  });
});

describe("atgSaleBarPill", () => {
  it("is Scheduled before opening and the phase pill after, so the bar never shows a LAX clock", () => {
    expect(atgSaleBarPill("before")).toEqual({ label: "Scheduled", dot: false });
    expect(atgSaleBarPill("live")).toEqual({ label: "Live on LAX Auctions", dot: true });
    expect(atgSaleBarPill("ended")).toBeNull();
    expect(atgSaleBarPill(null)).toBeNull();
  });
});
