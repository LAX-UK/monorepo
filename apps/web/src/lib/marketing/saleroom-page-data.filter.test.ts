import { saleroomPageDataService } from "@/lib/marketing/saleroom-page-data.service";
import type { Lot } from "@auction/types";
import { describe, expect, it } from "vitest";

const lots = ["active", "scheduled", "ended"].map(
  (status, i) => ({ id: String(i), status, title: `Lot ${i}` }) as unknown as Lot,
);

describe("filterCatalogLots by status", () => {
  it.each([
    ["live", ["active"]],
    ["upcoming", ["scheduled"]],
    ["ended", ["ended"]],
    // Withdrawn lots are rows of their own, so no card matches.
    ["withdrawn", []],
  ] as const)("keeps the %s cards", (statusFilter, expected) => {
    const kept = saleroomPageDataService.filterCatalogLots(lots, {
      statusFilter,
      catalogSearch: "",
    });
    expect(kept.map((lot) => lot.status)).toEqual(expected);
  });
});
