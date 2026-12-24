import { saleLensItems } from "@/lib/admin/catalog/sales-lenses";
import { describe, expect, it } from "vitest";
import { applySalesLensBadges } from "./apply-sales-lens-badges";

const lenses = saleLensItems({});

describe("applySalesLensBadges", () => {
  it("gives every tab its count, zero included", () => {
    const items = applySalesLensBadges(lenses, {
      all: 16,
      upcoming: 0,
      live: 0,
      closed: 7,
      settled: 1,
      setup: 2,
    });
    expect(items.map((item) => [item.id, item.badge])).toEqual([
      ["all", 16],
      ["upcoming", 0],
      ["live", 0],
      ["closed", 7],
      ["settled", 1],
      ["setup", 2],
    ]);
  });

  it("gives no tab a count when the counts could not be read, so a failure never reads as zero", () => {
    const items = applySalesLensBadges(lenses, null);
    expect(items).toHaveLength(lenses.length);
    for (const item of items) expect(item.badge).toBeUndefined();
  });
});
