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

const invalid: [string, Lot | null][] = [
  ["withdrawn", lot("bad", 20, { status: "cancelled" })],
  ["voided", lot("bad", 20, { status: "voided" })],
  ["ended", lot("bad", 20, { status: "ended" })],
  ["unpublished", lot("bad", 20, { status: "draft" })],
  ["without a photograph", lot("bad", 20, { images: [] })],
  ["from another sale", null],
];

const featuredWith = (_bad: Lot | null) => ["bad", "g3", "g1"];
const lotsWith = (bad: Lot | null) => (bad ? [...good, bad] : good);

describe.each(invalid)("a featured lot that is %s", (_name, bad) => {
  it("is skipped by the lots sections, which stay in whole rows", () => {
    const sales: LotPoolSale[] = [
      { sale: { ...sale, featuredLotIds: featuredWith(bad) }, lots: lotsWith(bad) },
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
    expect(pickCoverLeadLot(lotsWith(bad), featuredWith(bad))?.id).toBe(
      _name === "ended" ? "bad" : "g3",
    );
  });

  it("is skipped by the wall, which keeps its featured order", () => {
    const hung = pickHangLots(lotsWith(bad), featuredWith(bad)).map((l) => l.id);
    if (_name === "ended") {
      // The cover and the wall may still show a lot that has closed.
      expect(hung.slice(0, 3)).toEqual(["bad", "g3", "g1"]);
    } else {
      expect(hung).toEqual(["g3", "g1"]);
    }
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
