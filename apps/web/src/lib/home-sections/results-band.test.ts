import { hangSale } from "@/lib/hang/hang-fixtures";
import { ATG_SOLD_NOTE, buildResultsBand } from "@/lib/home-sections/results-band";
import { buildResultsRows } from "@/lib/marketing/results-page.vm";
import type { SaleListRow } from "@/lib/sale-list-row";
import type { SaleResultTopLot, SaleResultsSummary } from "@auction/domain";
import { describe, expect, it } from "vitest";

const now = new Date("2026-11-12T12:00:00.000Z");

const lot = (n: number, over: Partial<SaleResultTopLot> = {}): SaleResultTopLot => ({
  lotId: `lot-${n}`,
  lotNumber: n,
  title: `Work ${n}`,
  images: [`/img/${n}.jpg`],
  price: { amountMinor: 875000 - n * 100000, currency: "GBP" },
  ...over,
});

const final = (over: Partial<Extract<SaleResultsSummary, { state: "final" }>> = {}) =>
  ({
    state: "final",
    lotCount: 8,
    soldCount: 6,
    currency: "GBP",
    totalWithPremium: "42000.00",
    topLot: { lotId: "lot-0", priceWithPremium: "8750.00" },
    topLots: [lot(0), lot(1), lot(2), lot(3)],
    soldAtLaxAuctions: false,
    endedAt: "2026-11-09T20:00:00.000Z",
    ...over,
  }) satisfies SaleResultsSummary;

function row(id: string, summary: SaleResultsSummary | null, endTime = "2026-11-09T20:00:00.000Z") {
  return {
    sale: hangSale({ id, title: `Sale ${id}`, status: "ended", endTime: new Date(endTime) }),
    lots: [],
    lotCount: 8,
    resultsSummary: summary,
  } satisfies SaleListRow;
}

const band = (rows: SaleListRow[]) =>
  buildResultsBand({ rows, subtitle: "Prices include buyer’s premium", now });

describe("buildResultsBand", () => {
  it("shows only the most recent sale, whatever order the rows come in", () => {
    const rows = ["a", "b", "c", "d"].map((id, i) =>
      row(
        id,
        final({ endedAt: `2026-11-0${9 - i}T20:00:00.000Z` }),
        `2026-11-0${9 - i}T20:00:00.000Z`,
      ),
    );
    expect(band(rows)?.rows.map((r) => r.id)).toEqual(["a"]);
    expect(band([...rows].reverse())?.rows.map((r) => r.id)).toEqual(["a"]);
  });

  it("leaves out pending and nothing-sold sales, and is hidden when none qualify", () => {
    const rows = [
      row("pending", { state: "finalising", pendingLotCount: 2 }),
      row("none", final({ soldCount: 0 })),
      row("absent", null),
      row("ok", final()),
    ];
    expect(band(rows)?.rows.map((r) => r.id)).toEqual(["ok"]);
    expect(band(rows.slice(0, 3))).toBeNull();
  });

  it("carries the heading link and subtitle", () => {
    const b = band([row("ok", final())]);
    expect(b?.subtitle).toBe("Prices include buyer’s premium");
    expect(b?.seeAll.label).toBe("All results");
  });

  it("builds tiles: Top lot, then lot numbers, whole-money prices, accessible names", () => {
    const [r] = band([row("ok", final())])?.rows ?? [];
    expect(r?.figures).toEqual({ state: "final", sold: "6 of 8", total: "£42,000" });
    expect(r?.endedLabel).toBe("Ended Mon 9 Nov · online");
    const tiles = r?.strip?.tiles ?? [];
    expect(tiles.map((t) => t.label)).toEqual(["Top lot", "Lot 1", "Lot 2", "Lot 3"]);
    expect(tiles[0]?.price).toBe("£8,750");
    expect(tiles[0]?.name).toBe("Lot 0, Work 0, sold for £8,750");
    expect(tiles[0]?.href).toBe("/lot/work-0/lot-0");
  });

  it("shows only the tiles that exist when fewer than four lots", () => {
    const [r] = band([row("ok", final({ topLots: [lot(0), lot(1)] }))])?.rows ?? [];
    expect(r?.strip?.tiles).toHaveLength(2);
  });

  it("drops the strip when no lot has a photograph", () => {
    const noPics = [lot(0, { images: [] }), lot(1, { images: [] })];
    const [r] = band([row("ok", final({ topLots: noPics }))])?.rows ?? [];
    expect(r?.strip?.tiles).toEqual([]);
  });

  it("shows an ATG sale's Sold but no Total, no prices, 'Lot N' on every tile and one note", () => {
    const atg = final({
      totalWithPremium: null,
      soldAtLaxAuctions: true,
      topLot: { lotId: "lot-0", priceWithPremium: "0.00" },
      topLots: [lot(1, { price: null }), lot(2, { price: null }), lot(3, { price: null })],
    });
    const [r] = band([row("atg", atg)])?.rows ?? [];
    expect(r?.figures).toEqual({ state: "final", sold: "6 of 8", total: null });
    const tiles = r?.strip?.tiles ?? [];
    expect(tiles.map((t) => t.label)).toEqual(["Lot 1", "Lot 2", "Lot 3"]);
    for (const t of tiles) {
      expect(t.price).toBeNull();
      expect(t.name).toContain("sold at LAX Auctions");
    }
    expect(r?.strip?.note).toBe(ATG_SOLD_NOTE);
  });

  it("labels 'Top lot' by identity, wherever the top lot sits in the list", () => {
    const [r] =
      band([row("ok", final({ topLot: { lotId: "lot-2", priceWithPremium: "9.00" } }))])?.rows ??
      [];
    expect((r?.strip?.tiles ?? []).map((t) => t.label)).toEqual([
      "Lot 0",
      "Lot 1",
      "Top lot",
      "Lot 3",
    ]);
    expect(r?.strip?.note).toBeNull();
  });

  it("has no 'Top lot' tile when the true top lot is not listable", () => {
    const [r] =
      band([
        row(
          "ok",
          final({
            topLot: { lotId: "lot-9", priceWithPremium: "9.00" },
            topLots: [lot(0), lot(1, { images: [] }), lot(2)],
          }),
        ),
      ])?.rows ?? [];
    expect((r?.strip?.tiles ?? []).map((t) => t.label)).toEqual(["Lot 0", "Lot 2"]);
  });

  it("names a sold lot with no price 'sold' and no number by its title", () => {
    const [r] =
      band([
        row(
          "ok",
          final({
            topLots: [
              lot(0, { price: null }),
              lot(1, { lotNumber: null, title: "A very long untitled study of the harbour" }),
            ],
          }),
        ),
      ])?.rows ?? [];
    const [priceless, numberless] = r?.strip?.tiles ?? [];
    expect(priceless?.price).toBeNull();
    expect(priceless?.name).toMatch(/, sold$/);
    expect(numberless?.label).toMatch(/^A very long untitled.*…$/);
    expect(numberless?.name).toBe("A very long untitled study of the harbour, sold for £7,750");
  });

  it("formats a seven-figure price whole, from minor units", () => {
    const [r] =
      band([
        row(
          "ok",
          final({ topLots: [lot(0, { price: { amountMinor: 125000000, currency: "GBP" } })] }),
        ),
      ])?.rows ?? [];
    expect(r?.strip?.tiles[0]?.price).toBe("£1,250,000");
    expect(r?.strip?.tiles[0]?.name).toBe("Lot 0, Work 0, sold for £1,250,000");
  });

  it("leaves the Results page rows without a strip", () => {
    const rows = buildResultsRows([row("ok", final())], now);
    expect(rows[0]).not.toHaveProperty("strip");
  });
});
