import { buildSalesListKpiTiles } from "@/lib/admin/sales/build-sales-list-kpi-tiles";
import { ZERO_SALES_SUMMARY } from "@/lib/admin/sales/sales-summary.fixture";
import { describe, expect, it } from "vitest";

describe("buildSalesListKpiTiles", () => {
  it("returns six dashboard KPI tiles with sparklines", () => {
    const tiles = buildSalesListKpiTiles({
      summary: {
        ...ZERO_SALES_SUMMARY,
        activeCount: 3,
        upcomingCount: 2,
        draftCount: 5,
        completedCount: 10,
        lensCounts: { all: 20, drafts: 5, upcoming: 2, live: 3, ended: 10, cancelled: 0 },
      },
      salesTrend: { currentTotal: 4, priorTotal: 2, dailyCounts: [1, 2, 3] },
      salesHammerTrend: { currentTotal: 100, priorTotal: 80, dailyCounts: [2, 3, 4] },
      periodDays: 30,
    });

    expect(tiles).toHaveLength(6);
    for (const tile of tiles) {
      expect(tile.variant).toBe("dashboard");
      expect(tile.trend?.length).toBeGreaterThan(0);
    }
    expect(tiles[0]?.label).toBe("Active sales");
    expect(tiles[1]?.label).toBe("New sales");
  });
});
