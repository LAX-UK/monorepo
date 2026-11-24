import { hangLot, hangSale } from "@/lib/hang/hang-fixtures";
import { buildLotStrip } from "@/lib/home-sections/lot-strip";
import type { Lot } from "@auction/types";
import { describe, expect, it } from "vitest";

const sale = hangSale({ id: "s", status: "scheduled" });
const lot = (n: number, over: Partial<Lot> = {}): Lot =>
  hangLot({
    id: `l${n}`,
    saleId: "s",
    lotNumber: n,
    status: "scheduled",
    images: [`/img/${n}.jpg`],
    categoryId: "paintings",
    ...over,
  });
const est = (low: string): Partial<Lot> => ({
  marketingDetails: { estimate: { low, high: "99999", currency: "GBP" } },
});
const input = (lots: Lot[], over: Record<string, unknown> = {}) => ({
  sale,
  lots,
  lotCount: lots.length,
  layout: "row" as const,
  claimed: new Set<string>(),
  departmentOf: (l: Lot) => l.categoryId,
  ...over,
});
const ids = (s: ReturnType<typeof buildLotStrip>) => s?.lots.map((l) => l.id);

describe("buildLotStrip", () => {
  it("shows four lots on a row card", () => {
    const lots = [1, 2, 3, 4].map((n) => lot(n, { categoryId: `d${n}` }));
    expect(ids(buildLotStrip(input(lots)))).toHaveLength(4);
  });

  it("shows no strip under four lots with a photo, and never pads", () => {
    const lots = [lot(1), lot(2), lot(3), lot(4, { images: [] }), lot(5, { images: [] })];
    expect(buildLotStrip(input(lots))).toBeNull();
    expect(buildLotStrip(input([]))).toBeNull();
  });

  it("shows no strip before the catalogue is published", () => {
    const lots = [1, 2, 3, 4].map((n) => lot(n, { categoryId: `d${n}` }));
    const draft = hangSale({ id: "s", status: "draft" });
    expect(buildLotStrip(input(lots, { sale: draft }))).toBeNull();
    const test = hangSale({ id: "s", status: "scheduled", isTest: true });
    expect(buildLotStrip(input(lots, { sale: test }))).toBeNull();
  });

  it("leaves out sold, withdrawn and draft lots", () => {
    const lots = [
      lot(1),
      lot(2),
      lot(3),
      lot(4, { status: "ended" }),
      lot(5, { status: "cancelled" }),
      lot(6, { status: "draft" }),
    ];
    expect(buildLotStrip(input(lots))).toBeNull();
  });

  it("counts only lots the cover, hang and rails left (each lot once on the page)", () => {
    const lots = [1, 2, 3, 4, 5].map((n) => lot(n, { categoryId: `d${n}` }));
    expect(buildLotStrip(input(lots, { claimed: new Set(["l1", "l2"]) }))).toBeNull();
    const strip = buildLotStrip(input(lots, { claimed: new Set(["l1"]) }));
    expect(ids(strip)).toEqual(expect.not.arrayContaining(["l1"]));
    expect(ids(strip)).toHaveLength(4);
  });

  it("puts featured lots first, in the order staff set, then the highest low estimate", () => {
    const lots = [
      lot(1, { ...est("100"), categoryId: "a" }),
      lot(2, { ...est("9000"), categoryId: "b" }),
      lot(3, { ...est("500"), categoryId: "c" }),
      lot(4, { ...est("2000"), categoryId: "d" }),
      lot(5, { ...est("50"), categoryId: "e" }),
    ];
    const featured = hangSale({ id: "s", status: "scheduled", featuredLotIds: ["l5", "l1"] });
    expect(ids(buildLotStrip(input(lots, { sale: featured })))).toEqual(["l5", "l1", "l2", "l4"]);
    expect(ids(buildLotStrip(input(lots)))).toEqual(["l2", "l4", "l3", "l1"]);
  });

  it("ranks a lot with no estimate last, then by lot number", () => {
    const lots = [
      lot(3, { categoryId: "a" }),
      lot(1, { categoryId: "b" }),
      lot(2, { categoryId: "c" }),
      lot(4, { ...est("10"), categoryId: "d" }),
      lot(5, { categoryId: "e" }),
    ];
    expect(ids(buildLotStrip(input(lots, { lotCount: 5 })))).toEqual(["l4", "l1", "l2", "l3"]);
  });

  it("takes at most two a department while other departments have lots", () => {
    const lots = [
      lot(1, { ...est("9000"), categoryId: "cars" }),
      lot(2, { ...est("8000"), categoryId: "cars" }),
      lot(3, { ...est("7000"), categoryId: "cars" }),
      lot(4, { ...est("6000"), categoryId: "watches" }),
      lot(5, { ...est("10"), categoryId: "bags" }),
    ];
    expect(ids(buildLotStrip(input(lots)))).toEqual(["l1", "l2", "l4", "l5"]);
  });

  it("lifts the cap when nothing else is left, so a sale of only cars still shows", () => {
    const lots = [1, 2, 3, 4, 5].map((n) =>
      lot(n, { ...est(String(1000 - n)), categoryId: "cars" }),
    );
    expect(ids(buildLotStrip(input(lots)))).toEqual(["l1", "l2", "l3", "l4"]);
  });

  it("caps by department, not by a lot's first category", () => {
    // Three paintings whose first category is a style, and a watch and a car that rank lower.
    const painting = (n: number, style: string, low: string) =>
      lot(n, { ...est(low), categoryIds: [style, "paintings"], categoryId: style });
    const lots = [
      painting(1, "impressionism", "9000"),
      painting(2, "old-masters", "8000"),
      painting(3, "modern", "7000"),
      lot(4, { ...est("100"), categoryIds: ["watches"], categoryId: "watches" }),
      lot(5, { ...est("50"), categoryIds: ["cars"], categoryId: "cars" }),
    ];
    const departmentOf = (l: Lot) =>
      l.categoryIds?.includes("paintings") ? "paintings" : l.categoryId;
    expect(ids(buildLotStrip(input(lots, { departmentOf })))).toEqual(["l1", "l2", "l4", "l5"]);
  });

  it("counts a lot with an empty first picture as having none", () => {
    const lots = [lot(1), lot(2), lot(3), lot(4, { images: [""] })].map((l, i) => ({
      ...l,
      categoryId: `d${i}`,
    }));
    expect(buildLotStrip(input(lots))).toBeNull();
  });

  it("adds a +N tile for the lots beyond the four on a row card", () => {
    const lots = [1, 2, 3, 4, 5].map((n) => lot(n, { categoryId: `d${n}` }));
    expect(buildLotStrip(input(lots, { lotCount: 30 }))?.moreCount).toBe(26);
    expect(buildLotStrip(input(lots.slice(0, 4), { lotCount: 4 }))?.moreCount).toBe(0);
  });

  it("shows five on a feature card and no tile", () => {
    const lots = [1, 2, 3, 4, 5, 6].map((n) => lot(n, { categoryId: `d${n}` }));
    const strip = buildLotStrip(input(lots, { layout: "feature", lotCount: 30 }));
    expect(strip?.lots).toHaveLength(5);
    expect(strip?.moreCount).toBe(0);
    const four = buildLotStrip(input(lots.slice(0, 4), { layout: "feature" }));
    expect(four?.lots).toHaveLength(4);
  });
});
