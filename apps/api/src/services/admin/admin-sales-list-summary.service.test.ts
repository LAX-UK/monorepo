import { describe, expect, it, vi } from "vitest";
import { AdminSalesListSummaryService } from "./admin-sales-list-summary.service.js";

const NOW = new Date("2026-12-13T18:00:00Z");

/** A sales repository whose counts are answered by the filter that asks for them. */
function build(options: { laxHammer?: string; atgHammer?: string } = {}) {
  const countMatching = vi.fn(
    async (filter: {
      staffState?: { bucket: string };
      atgOwned?: boolean;
      needsSetup?: boolean;
      excludeTestSales?: boolean;
      settlementStatus?: string;
    }) => {
      const cards = filter.excludeTestSales === true;
      const bucket = filter.staffState?.bucket;
      if (filter.needsSetup) return cards ? 1 : 4;
      if (bucket === "live") return filter.atgOwned ? 2 : cards ? 5 : 6;
      if (bucket === "upcoming") return filter.atgOwned ? 1 : cards ? 3 : 4;
      if (bucket === "draft") return 7;
      if (bucket === "ended") return filter.settlementStatus === "settled" ? 9 : 8;
      return 30;
    },
  );
  const sumEndedHammer = vi.fn(async () => ({ total: options.laxHammer ?? "1000.00", count: 3 }));
  const sumClosedHammer = vi.fn(async () => options.atgHammer ?? "18400.00");
  const service = new AdminSalesListSummaryService(
    { countMatching, avgLotsPerSale: vi.fn(async () => 12) } as never,
    { sumEndedHammer } as never,
    { sumClosedHammer },
    () => NOW,
  );
  return { service, countMatching, sumEndedHammer, sumClosedHammer };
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
      upcoming: 4,
      live: 6,
      closed: 8,
      settled: 9,
      setup: 4,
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
