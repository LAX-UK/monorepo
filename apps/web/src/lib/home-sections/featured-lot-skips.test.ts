import { hangLot, hangSale } from "@/lib/hang/hang-fixtures";
import { pickHangLots } from "@/lib/hang/hang-selection";
import { type LotPoolSale, pickLotPool } from "@/lib/home-sections/lot-pool";
import { pickCoverLeadLot } from "@/lib/marketing-cover/cover-lead-lot";
import type { Lot } from "@auction/types";
import { describe, expect, it } from "vitest";

/**
 * A featured lot the page cannot show is skipped by every section, silently: nothing throws and
 * the next lot takes its place, so a row is never left short.
 */
const sale = hangSale({ id: "s", status: "active" });
const lot = (id: string, number: number, over: Partial<Lot> = {}) =>
  hangLot({ id, saleId: "s", lotNumber: number, images: [`/${id}.jpg`], ...over });

const good = Array.from({ length: 10 }, (_, i) => lot(`g${i + 1}`, i + 1));

/**
 * Each row also says what leads the cover and the wall: the cover and the wall may still show a lot
 * that has closed, so an ended lot leads them; every other invalid lot is skipped.
 */
const invalid: [string, Lot | null, string, string[]][] = [
  ["withdrawn", lot("bad", 20, { status: "cancelled" }), "g3", ["g3", "g1"]],
  ["voided", lot("bad", 20, { status: "voided" }), "g3", ["g3", "g1"]],
  ["ended", lot("bad", 20, { status: "ended" }), "bad", ["bad", "g3", "g1"]],
  ["unpublished", lot("bad", 20, { status: "draft" }), "g3", ["g3", "g1"]],
  ["without a photograph", lot("bad", 20, { images: [] }), "g3", ["g3", "g1"]],
  ["from another sale", null, "g3", ["g3", "g1"]],
];

const featuredWith = ["bad", "g3", "g1"];
const lotsWith = (bad: Lot | null) => (bad ? [...good, bad] : good);

describe.each(invalid)("a featured lot that is %s", (_name, bad, coverLead, wall) => {
  it("is skipped by the lots sections, which stay in whole rows", () => {
    const sales: LotPoolSale[] = [
      { sale: { ...sale, featuredLotIds: featuredWith }, lots: lotsWith(bad) },
    ];
    const ids = pickLotPool({
      sales,
      claimed: new Set(),
      departmentOf: (l) => l.categoryId,
    }).map((l) => l.id);
    expect(ids).not.toContain("bad");
    expect(ids.slice(0, 2)).toEqual(["g3", "g1"]);
    expect(ids.length % 4).toBe(0);
    expect(ids).toHaveLength(8);
  });

  it("is skipped by the cover, which leads with the next featured lot", () => {
    expect(pickCoverLeadLot(lotsWith(bad), featuredWith)?.id).toBe(coverLead);
  });

  it("is skipped by the wall, which keeps its featured order", () => {
    const hung = pickHangLots(lotsWith(bad), featuredWith).map((l) => l.id);
    expect(hung.slice(0, wall.length)).toEqual(wall);
    expect(hung.includes("bad")).toBe(wall.includes("bad"));
  });
});

describe("featured lots when none can show", () => {
  it("fall back to the sale's own lots without throwing", () => {
    const gone = lot("bad", 20, { status: "cancelled" });
    expect(() => pickCoverLeadLot([gone], ["bad", "missing"])).not.toThrow();
    expect(pickCoverLeadLot([gone], ["bad", "missing"])).toBeNull();
    expect(pickHangLots([gone], ["bad", "missing"])).toEqual([]);
  });
});
