import { hangLot, hangSale } from "@/lib/hang/hang-fixtures";
import { type LotPoolSale, pickLotPool, pickLotPoolTraced } from "@/lib/home-sections/lot-pool";
import type { Lot, Sale } from "@auction/types";
import { describe, expect, it } from "vitest";

/** `count` photographed lots of one sale, numbered from 1, all in `department` unless told. */
function saleWith(
  id: string,
  count: number,
  department: string | ((index: number) => string) = "art",
  sale: Partial<Sale> = {},
): LotPoolSale {
  const lots = Array.from({ length: count }, (_, i) =>
    hangLot({
      id: `${id}-${i + 1}`,
      saleId: id,
      lotNumber: i + 1,
      images: [`/${id}-${i + 1}.jpg`],
      categoryId: typeof department === "string" ? department : department(i),
    }),
  );
  return { sale: hangSale({ id, ...sale }), lots };
}

/** Departments are the lot's category, as `departmentKeyOf` returns for an unlisted category. */
const departmentOf = (lot: Lot) => lot.categoryId;
const pick = (sales: LotPoolSale[], claimed: string[] = []) =>
  pickLotPool({ sales, claimed: new Set(claimed), departmentOf }).map((lot) => lot.id);
const bySale = (ids: string[]) => {
  const counts: Record<string, number> = {};
  for (const id of ids) {
    const sale = id.split("-")[0] as string;
    counts[sale] = (counts[sale] ?? 0) + 1;
  }
  return counts;
};

describe("pickLotPool", () => {
  it("takes one lot from each sale in turn, in the order the sales are given", () => {
    expect(pick([saleWith("a", 6), saleWith("b", 7)])).toEqual([
      "a-1",
      "b-1",
      "a-2",
      "b-2",
      "a-3",
      "b-3",
      "a-4",
      "b-4",
    ]);
  });

  it("shows eight across three sales of forty lots, never more than one round ahead", () => {
    const ids = pick([saleWith("a", 40), saleWith("b", 40), saleWith("c", 40)]);
    expect(ids).toHaveLength(8);
    expect(bySale(ids)).toEqual({ a: 3, b: 3, c: 2 });
  });

  it("takes the whole eight from one large sale, in catalogue order", () => {
    expect(pick([saleWith("atg", 200)])).toEqual(
      Array.from({ length: 8 }, (_, i) => `atg-${i + 1}`),
    );
  });

  it("leaves out the lots the cover and the hang took", () => {
    const ids = pick([saleWith("a", 6), saleWith("b", 7)], ["a-1", "a-2", "a-3", "a-4", "a-5"]);
    expect(ids).toEqual(["a-6", "b-1", "b-2", "b-3", "b-4", "b-5", "b-6", "b-7"]);
  });

  it("shows whole rows: seven lots show four, and under four the section is empty", () => {
    expect(pick([saleWith("a", 3), saleWith("b", 4)])).toHaveLength(4);
    expect(pick([saleWith("a", 3)])).toEqual([]);
    expect(pick([saleWith("a", 6)], ["a-1", "a-2", "a-3"])).toEqual([]);
    expect(pick([])).toEqual([]);
  });

  it("starts with the lots staff featured in a sale", () => {
    const sale = saleWith("a", 8, "art", { featuredLotIds: ["a-7", "a-5"] });
    expect(pick([sale]).slice(0, 4)).toEqual(["a-7", "a-5", "a-1", "a-2"]);
  });

  it("takes at most three from a department while other departments have lots", () => {
    const sale = saleWith(
      "a",
      30,
      (i) => ["art", "watches", "books"][Math.floor(i / 10)] as string,
    );
    const ids = pick([sale]);
    const departments = sale.lots.filter((lot) => ids.includes(lot.id)).map(departmentOf);
    expect(departments.filter((d) => d === "art")).toHaveLength(3);
    expect(departments.filter((d) => d === "watches")).toHaveLength(3);
    expect(departments.filter((d) => d === "books")).toHaveLength(2);
  });

  it("keeps the cap across sales, not per sale", () => {
    const art = saleWith("a", 10, "art");
    const watches = saleWith("b", 10, "watches");
    const books = saleWith("c", 10, "books");
    const ids = pick([art, watches, books]);
    expect(ids).toHaveLength(8);
    expect(Object.values(bySale(ids)).every((n) => n <= 3)).toBe(true);
  });

  it("shares the eight evenly between two departments once the cap gives way", () => {
    const sale = saleWith("a", 20, (i) => (i < 10 ? "art" : "watches"));
    const ids = pick([sale]);
    const departments = sale.lots.filter((lot) => ids.includes(lot.id)).map(departmentOf);
    expect(departments.filter((d) => d === "art")).toHaveLength(4);
    expect(departments.filter((d) => d === "watches")).toHaveLength(4);
  });

  it("never shows a lot that is sold, withdrawn, draft, private or without a photograph", () => {
    const sale = saleWith("a", 4);
    const bad: Lot[] = [
      hangLot({ id: "sold", saleId: "a", status: "ended", images: ["/x.jpg"] }),
      hangLot({ id: "withdrawn", saleId: "a", status: "cancelled", images: ["/x.jpg"] }),
      hangLot({ id: "draft", saleId: "a", status: "draft", images: ["/x.jpg"] }),
      hangLot({ id: "nophoto", saleId: "a", status: "active", images: [] }),
    ];
    const ids = pick([{ ...sale, lots: [...bad, ...sale.lots] }]);
    expect(ids).toEqual(["a-1", "a-2", "a-3", "a-4"]);
  });

  it("skips a sale whose catalogue is not public: draft and test sales", () => {
    const draft = saleWith("d", 8, "art", { status: "draft" });
    const test = saleWith("t", 8, "art", { isTest: true });
    expect(pick([draft, test])).toEqual([]);
    expect(pick([draft, saleWith("a", 4), test])).toEqual(["a-1", "a-2", "a-3", "a-4"]);
  });

  it("draws coming sales the same way: opening soonest first is the order given", () => {
    const coming = (id: string, start: string) =>
      saleWith(id, 6, "art", { status: "scheduled", startTime: new Date(start) });
    const ids = pick([coming("x", "2026-12-24T10:00:00Z"), coming("y", "2027-01-25T10:00:00Z")]);
    expect(ids.slice(0, 2)).toEqual(["x-1", "y-1"]);
    expect(bySale(ids)).toEqual({ x: 4, y: 4 });
  });

  it("keeps the department cap when a pinned sale of one department takes the first turns", () => {
    // The pinned sale comes first and is all watches; the other sale has art and cars.
    const ids = pick([
      saleWith("pin", 12, "watches"),
      saleWith("b", 12, (i) => (i % 2 === 0 ? "art" : "cars")),
    ]);
    const watches = ids.filter((id) => id.startsWith("pin-"));
    expect(ids[0]).toBe("pin-1");
    expect(watches).toHaveLength(3);
    expect(ids).toHaveLength(8);
  });

  it("gives full rows from the other sales when a pinned sale has nothing to show", () => {
    const ids = pick([saleWith("pin", 0), saleWith("a", 6), saleWith("b", 6)]);
    expect(ids).toHaveLength(8);
    expect(ids.some((id) => id.startsWith("pin-"))).toBe(false);
    expect(ids.slice(0, 2)).toEqual(["a-1", "b-1"]);
  });

  it("gives full rows from the other sales when the cover took every lot of the pinned sale", () => {
    const claimed = Array.from({ length: 3 }, (_, i) => `pin-${i + 1}`);
    const ids = pick([saleWith("pin", 3), saleWith("a", 6), saleWith("b", 6)], claimed);
    expect(ids).toHaveLength(8);
    expect(ids.every((id) => !id.startsWith("pin-"))).toBe(true);
  });
});

describe("pickLotPoolTraced", () => {
  const traced = (sales: LotPoolSale[], claimed: string[] = []) =>
    pickLotPoolTraced({ sales, claimed: new Set(claimed), departmentOf });

  it("returns the picked lots in order, featured first and departments balanced", () => {
    const sales = [
      saleWith("a", 12, (i) => (i % 2 ? "art" : "watches"), { featuredLotIds: ["a-9"] }),
      saleWith("b", 7, "books"),
    ];
    expect(traced(sales).lots.map((lot) => lot.id)).toEqual([
      "a-9",
      "b-1",
      "a-1",
      "b-2",
      "a-2",
      "b-3",
      "a-3",
      "a-4",
    ]);
  });

  it("says where a featured lot stood in the sale's list", () => {
    const sale = saleWith("a", 8, "art", { featuredLotIds: ["a-7", "a-5"] });
    const { trace } = traced([sale]);
    expect(trace.taken.get("a-7")).toEqual({
      saleId: "a",
      featuredRank: 1,
      passedOverForBalance: false,
    });
    expect(trace.taken.get("a-5")?.featuredRank).toBe(2);
    expect(trace.taken.get("a-1")?.featuredRank).toBeUndefined();
  });

  it("marks a lot taken after earlier lots were passed over for the department cap", () => {
    const sale = saleWith("a", 30, (i) => (i < 20 ? "art" : "watches"));
    const { trace } = traced([sale]);
    expect(trace.taken.get("a-1")?.passedOverForBalance).toBe(false);
    expect(trace.taken.get("a-21")?.passedOverForBalance).toBe(true);
  });

  it("names the featured lots it left out: over the department cap, or not reached", () => {
    const featured = ["a-1", "a-2", "a-3", "a-4", "a-5"];
    const sale = saleWith("a", 30, (i) => (i < 10 ? "art" : "watches"), {
      featuredLotIds: featured,
    });
    const { trace } = traced([sale, saleWith("b", 12, "books")]);
    expect(trace.leftOut.map((entry) => [entry.lotId, entry.reason.kind])).toEqual([
      ["a-4", "departmentCap"],
      ["a-5", "departmentCap"],
    ]);
    expect(trace.leftOut[0]).toMatchObject({ saleId: "a", featuredRank: 4 });
  });

  it("names a featured lot dropped to keep whole rows", () => {
    const a = saleWith("a", 4, "art");
    const b = saleWith("b", 3, "books", { featuredLotIds: ["b-1", "b-2", "b-3"] });
    const { trace, lots } = traced([a, b]);
    // Seven lots are taken; four make the whole row, so b's third featured lot is dropped.
    expect(lots).toHaveLength(4);
    expect(trace.taken.has("b-3")).toBe(false);
    expect(trace.leftOut).toEqual([
      { saleId: "b", lotId: "b-3", featuredRank: 3, reason: { kind: "rowTrim" } },
    ]);
  });

  it("reports belowMinimum, not rowTrim, for a featured lot in a pool too small to show", () => {
    const sale = saleWith("a", 3, "art", { featuredLotIds: ["a-2"] });
    const { lots, trace } = traced([sale]);
    expect(lots).toEqual([]);
    expect(trace.leftOut).toEqual([
      { saleId: "a", lotId: "a-2", featuredRank: 1, reason: { kind: "belowMinimum" } },
    ]);
  });

  it("is empty with no reasons when fewer than four lots can show", () => {
    const { lots, trace } = traced([saleWith("a", 3)]);
    expect(lots).toEqual([]);
    expect(trace.taken.size).toBe(0);
  });
});
