import {
  buildSaleroomHeroStats,
  resolveHeroCountdownEnd,
  resolveSaleroomHeroLiveTrailing,
} from "@/components/sections/saleroom/hero/saleroom-hero-copy";
import { describe, expect, it } from "vitest";

describe("saleroom-hero-copy", () => {
  it("resolves live lot count trailing copy", () => {
    expect(
      resolveSaleroomHeroLiveTrailing(
        { isLive: true, liveLotsCount: 1, itemsLabel: "120 lots" },
        { liveSession: null, catalogLotRefs: [] },
      ),
    ).toBe("· 1 open lot");
  });

  it("shows an ATG sale's count of lots, never a live count, in every phase", () => {
    const none = { liveSession: null, catalogLotRefs: [] };
    expect(
      resolveSaleroomHeroLiveTrailing(
        {
          isLive: true,
          liveLotsCount: 2,
          itemsLabel: "152 lots",
          external: { lotsLabel: "· 151 lots" },
        },
        none,
      ),
    ).toBe("· 151 lots");
    expect(
      resolveSaleroomHeroLiveTrailing(
        { isLive: false, itemsLabel: "152 lots", external: { lotsLabel: null } },
        none,
      ),
    ).toBe("");
  });

  it("pluralises live lot count", () => {
    expect(
      resolveSaleroomHeroLiveTrailing(
        { isLive: true, liveLotsCount: 3, itemsLabel: "120 lots" },
        { liveSession: null, catalogLotRefs: [] },
      ),
    ).toBe("· 3 open lots");
  });

  it("shows on-block hybrid copy when session is live", () => {
    expect(
      resolveSaleroomHeroLiveTrailing(
        { isLive: true, liveLotsCount: 2, itemsLabel: "12 lots" },
        {
          liveSession: { status: "live", currentLotId: "lot-2" },
          catalogLotRefs: [
            { id: "lot-1", lotNumber: 1, title: "Lot A" },
            { id: "lot-2", lotNumber: 2, title: "Lot B" },
          ],
        },
      ),
    ).toBe("· Lot 2 on the block · 12 lots");
  });

  it("names the lot on the block from the room's read when it is not on the page", () => {
    expect(
      resolveSaleroomHeroLiveTrailing(
        { isLive: true, liveLotsCount: 2, itemsLabel: "120 lots" },
        {
          liveSession: {
            status: "live",
            currentLotId: "lot-77",
            currentLot: { id: "lot-77", lotNumber: 77, title: "Lot 77" },
          },
          catalogLotRefs: [{ id: "lot-1", lotNumber: 1, title: "Lot A" }],
        },
      ),
    ).toBe("· Lot 77 on the block · 120 lots");
  });

  it("ignores a stale named lot once the room has moved on", () => {
    expect(
      resolveSaleroomHeroLiveTrailing(
        { isLive: true, liveLotsCount: 2, itemsLabel: "120 lots" },
        {
          liveSession: {
            status: "live",
            currentLotId: "lot-2",
            currentLot: { id: "lot-1", lotNumber: 1, title: "Lot A" },
          },
          catalogLotRefs: [{ id: "lot-2", lotNumber: 2, title: "Lot B" }],
        },
      ),
    ).toBe("· Lot 2 on the block · 120 lots");
  });

  it("resolves countdown end from sale status", () => {
    expect(
      resolveHeroCountdownEnd({
        status: "active",
        startTime: "2026-01-01T00:00:00.000Z",
        endTime: "2026-01-02T00:00:00.000Z",
        deliveryMode: "online",
      }),
    ).toBe("2026-01-02T00:00:00.000Z");
    expect(
      resolveHeroCountdownEnd({
        status: "scheduled",
        startTime: "2026-01-01T00:00:00.000Z",
        endTime: "2026-01-02T00:00:00.000Z",
        deliveryMode: "hybrid",
      }),
    ).toBe("2026-01-01T00:00:00.000Z");
    expect(
      resolveHeroCountdownEnd({
        status: "ended",
        startTime: "2026-01-01T00:00:00.000Z",
        endTime: "2026-01-02T00:00:00.000Z",
        deliveryMode: "hybrid",
      }),
    ).toBeNull();
  });

  it("suppresses past-end countdown for saleroom heroes", () => {
    expect(
      resolveHeroCountdownEnd(
        {
          status: "active",
          startTime: "2026-01-01T00:00:00.000Z",
          endTime: "2026-01-02T00:00:00.000Z",
          deliveryMode: "hybrid",
        },
        new Date("2026-01-03T00:00:00.000Z"),
      ),
    ).toBeNull();
  });

  it("builds hero stats with estimated total when present", () => {
    const stats = buildSaleroomHeroStats({
      itemsLabel: "40 lots",
      lotCount: 40,
      estimatedTotalLabel: "£8.4M",
    });
    expect(stats).toHaveLength(2);
    expect(stats[0]).toEqual(["Total lots", "40 lots"]);
    expect(stats[1]).toEqual(["Est. total", "£8.4M"]);
  });

  it("returns only total lots when estimated total is absent", () => {
    const stats = buildSaleroomHeroStats({
      itemsLabel: "40 lots",
      lotCount: 40,
    });
    expect(stats).toEqual([["Total lots", "40 lots"]]);
  });

  it("leaves the total out for a sale run on ATG, whose count is beside the pill", () => {
    expect(
      buildSaleroomHeroStats({
        itemsLabel: "40 lots",
        lotCount: 40,
        external: { lotsLabel: "· 40 lots" },
      }),
    ).toEqual([]);
  });

  it("states no lot count before any lot is published", () => {
    expect(buildSaleroomHeroStats({ itemsLabel: "0 lots", lotCount: 0 })).toEqual([]);
  });

  it("returns empty trailing when sale is not live with lot counts", () => {
    expect(
      resolveSaleroomHeroLiveTrailing(
        { isLive: false, itemsLabel: "120 lots" },
        { liveSession: null, catalogLotRefs: [] },
      ),
    ).toBe("");
  });
});
