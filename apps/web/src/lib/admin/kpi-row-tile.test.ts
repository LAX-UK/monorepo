import type { KpiRowTile } from "@/lib/admin/kpi-row-tile.types";
import { metricCellFromKpiTile } from "@auction/staff-ui";
import type { KpiTileProps } from "@auction/ui/components/kpi-tile";
import { describe, expect, expectTypeOf, it } from "vitest";
import { buildSnapshotKpiTile } from "./build-snapshot-kpi-tile";
import { buildTrendKpiTile } from "./build-trend-kpi-tile";

describe("KpiRowTile", () => {
  it("still fits the props of the tile renderer", () => {
    expectTypeOf<KpiRowTile>().toExtend<KpiTileProps>();
  });

  it("keeps the figures of a snapshot tile on the metric cell", () => {
    const tile = buildSnapshotKpiTile("Live now", 12, 7, { semanticTone: "warning" });
    const cell = metricCellFromKpiTile({ ...tile, id: "live" });
    expect(cell).toMatchObject({ id: "live", label: "Live now", value: "12", tone: "attention" });
    expect(cell.trend).toHaveLength(7);
  });

  it("keeps the figures of a trend tile on the metric cell", () => {
    const tile = buildTrendKpiTile(
      "New lots",
      { currentTotal: 30, priorTotal: 20, dailyCounts: [1, 2, 3, 4] },
      30,
      { trendTone: "info" },
    );
    const cell = metricCellFromKpiTile({ ...tile, id: "new" });
    expect(cell).toMatchObject({ id: "new", label: "New lots", value: tile.value });
    expect(cell.comparison?.text).toBe(tile.deltaPercent);
  });
});
