import { describe, expect, it, vi } from "vitest";
import { AdminSalesListSummaryService } from "./admin-sales-list-summary.service.js";

const NOW = new Date("2026-12-13T18:00:00Z");
const NEXT_START = new Date("2026-12-20T10:00:00Z");

/** A sales repository whose counts are answered by the filter that asks for them. */
function build(
  options: {
    laxHammer?: string;
    atgHammer?: string;
    needsSetup?: number;
    noLots?: number;
    noVenue?: number;
  } = {},
) {
  const countMatching = vi.fn(
    async (filter: {
      staffState?: { bucket: string };
      atgOwned?: boolean;
      needsSetup?: boolean;
      needsSetupReason?: string;
      excludeTestSales?: boolean;
      settlementStatus?: string;
    }) => {
      const cards = filter.excludeTestSales === true;
      const bucket = filter.staffState?.bucket;
      if (filter.needsSetupReason === "no_lots") return cards ? (options.noLots ?? 1) : 4;
      if (filter.needsSetupReason === "no_venue") return cards ? (options.noVenue ?? 0) : 0;
      if (filter.needsSetup) return cards ? (options.needsSetup ?? 1) : 4;
      if (bucket === "live") return filter.atgOwned ? 2 : cards ? 5 : 6;
      if (bucket === "upcoming") return filter.atgOwned ? 1 : cards ? 3 : 4;
      if (bucket === "draft") return 7;
      if (bucket === "cancelled") return 2;
      if (bucket === "ended") return filter.settlementStatus === "settled" ? 9 : 8;
      return 30;
    },
  );
  const list = vi.fn(async () => [{ id: "sale-1", startTime: NEXT_START }]);
  const sumEndedHammer = vi.fn(async () => ({ total: options.laxHammer ?? "1000.00", count: 3 }));
  const sumClosedHammer = vi.fn(async () => options.atgHammer ?? "18400.00");
  const service = new AdminSalesListSummaryService(
    { countMatching, list, avgLotsPerSale: vi.fn(async () => 12) } as never,
    { sumEndedHammer } as never,
    { sumClosedHammer },
    () => NOW,
  );
  return { service, countMatching, list, sumEndedHammer, sumClosedHammer };
}

describe("AdminSalesListSummaryService", () => {
  it("counts the cards by the staff state, with the sales on ATG as a hint", async () => {
    const { service } = build();
    const summary = await service.getSummary();
    expect(summary).toMatchObject({
      activeCount: 5,
      atgActiveCount: 2,
      upcomingCount: 3,
      atgUpcomingCount: 1,
      draftCount: 7,
      draftNeedsSetupCount: 1,
    });
  });

  it("names when the next sale starts, test sales left out, for the Live tab's empty state", async () => {
    const { service, list } = build();
    const summary = await service.getSummary();
    expect(summary.nextSaleStartsAt).toBe("2026-12-20T10:00:00.000Z");
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({
        staffState: { bucket: "upcoming", now: NOW },
        excludeTestSales: true,
        sort: "startAsc",
        limit: 1,
      }),
    );
  });

  it("says why drafts need setting up, and names the sale when only one does", async () => {
    const { service, list } = build({ needsSetup: 1, noLots: 1, noVenue: 0 });
    const summary = await service.getSummary();
    expect(summary.draftSetup).toEqual({ noLotsCount: 1, noVenueCount: 0, saleId: "sale-1" });
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({
        needsSetup: true,
        staffState: { bucket: "draft", now: NOW },
        excludeTestSales: true,
        limit: 1,
        offset: 0,
      }),
    );
  });

  it("names no sale when several drafts need setting up", async () => {
    const { service, list } = build({ needsSetup: 3, noLots: 2, noVenue: 2 });
    const summary = await service.getSummary();
    expect(summary.draftSetup).toEqual({ noLotsCount: 2, noVenueCount: 2, saleId: null });
    expect(list).not.toHaveBeenCalledWith(expect.objectContaining({ needsSetup: true }));
  });

  it("names no next start when nothing is upcoming", async () => {
    const { service, countMatching, list } = build();
    countMatching.mockImplementation(async (filter) =>
      filter.staffState?.bucket === "upcoming" ? 0 : 1,
    );
    expect((await service.getSummary()).nextSaleStartsAt).toBeNull();
    expect(list).not.toHaveBeenCalledWith(expect.objectContaining({ sort: "startAsc" }));
  });

  it("leaves test sales and private-test auctions out of the cards, but not the tabs", async () => {
    const { service, countMatching } = build();
    const summary = await service.getSummary();
    expect(countMatching).toHaveBeenCalledWith(
      expect.objectContaining({
        staffState: { bucket: "live", now: NOW },
        excludeTestSales: true,
        excludeAtgPrivateTest: true,
      }),
    );
    expect(summary.lensCounts).toEqual({
      all: 30,
      drafts: 7,
      upcoming: 4,
      live: 6,
      ended: 8,
      cancelled: 2,
    });
  });

  it("totals the hammer of the last 12 months, LAX and ATG together", async () => {
    const { service, sumEndedHammer, sumClosedHammer } = build();
    const summary = await service.getSummary();
    const since = new Date("2025-12-13T18:00:00Z");
    expect(sumEndedHammer).toHaveBeenCalledWith({ endedSince: since, excludeTestSales: true });
    expect(sumClosedHammer).toHaveBeenCalledWith(since);
    expect(summary.totalHammerValue).toBe("19400.00");
    expect(summary.atgHammerValue).toBe("18400.00");
  });
});
