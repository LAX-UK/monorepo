import { describe, expect, it } from "vitest";
import {
  EXTERNAL_RESULTS_SETTLING_MS,
  type SaleResultLot,
  type SaleResultsSaleContext,
  TOP_RESULT_LOTS_PER_SALE,
  saleHasResultsPhase,
  summariseSaleResults,
} from "./sale-results-summary.js";

const NOW = new Date("2026-11-01T12:00:00Z");
const SALE_END = new Date("2026-10-31T18:00:00Z");

const sale: SaleResultsSaleContext = {
  status: "ended",
  endTime: SALE_END,
  externalState: null,
  externalResultsLanded: false,
};

function lot(overrides: Partial<SaleResultLot> & { id: string }): SaleResultLot {
  return {
    lotNumber: null,
    title: `Lot ${overrides.id}`,
    images: [],
    listable: true,
    status: "ended",
    currentPrice: "100.00",
    hasWinner: true,
    endTime: SALE_END,
    extendedUntil: null,
    external: false,
    externalSold: false,
    ...overrides,
  };
}

/** Flat 20% premium. */
const withPremium = (l: SaleResultLot) => (Number.parseFloat(l.currentPrice) * 1.2).toFixed(2);

const summarise = (lots: SaleResultLot[], saleOverride: Partial<SaleResultsSaleContext> = {}) =>
  summariseSaleResults({ sale: { ...sale, ...saleOverride }, lots, now: NOW, withPremium });

describe("saleHasResultsPhase", () => {
  it("is true once the sale has ended, or its external auction has", () => {
    expect(saleHasResultsPhase({ status: "ended", externalState: null })).toBe(true);
    expect(saleHasResultsPhase({ status: "draft", externalState: "ended" })).toBe(true);
  });

  it("is false before that", () => {
    expect(saleHasResultsPhase({ status: "active", externalState: null })).toBe(false);
    expect(saleHasResultsPhase({ status: "draft", externalState: "live" })).toBe(false);
  });
});

describe("summariseSaleResults", () => {
  it("has no summary before the sale ends", () => {
    expect(summarise([lot({ id: "a" })], { status: "active" })).toBeNull();
  });

  it("is final with sold of total, the total with premium and the top lot", () => {
    const result = summarise([
      lot({ id: "a", currentPrice: "100.00" }),
      lot({ id: "b", currentPrice: "500.00" }),
      lot({ id: "c", hasWinner: false, currentPrice: "50.00" }),
    ]);
    expect(result).toMatchObject({
      state: "final",
      lotCount: 3,
      soldCount: 2,
      currency: "GBP",
      totalWithPremium: "720.00",
      topLot: { lotId: "b", priceWithPremium: "600.00" },
      topLots: [
        { lotId: "b", price: { amountMinor: 60000, currency: "GBP" } },
        { lotId: "a", price: { amountMinor: 12000, currency: "GBP" } },
      ],
      soldAtLaxAuctions: false,
      endedAt: SALE_END.toISOString(),
    });
  });

  it("is final with no top lot when nothing sold", () => {
    const result = summarise([lot({ id: "a", hasWinner: false })]);
    expect(result).toMatchObject({
      state: "final",
      lotCount: 1,
      soldCount: 0,
      totalWithPremium: "0.00",
      topLot: null,
    });
  });

  it("is finalising while a lot is still bidding, with no figures", () => {
    const result = summarise([
      lot({ id: "a" }),
      lot({ id: "b", status: "active", extendedUntil: new Date("2026-11-01T12:05:00Z") }),
    ]);
    expect(result).toEqual({ state: "finalising", pendingLotCount: 1 });
  });

  it("does not count withdrawn, voided, draft or scheduled lots", () => {
    const result = summarise([
      lot({ id: "a" }),
      lot({ id: "w", status: "cancelled" }),
      lot({ id: "v", status: "voided" }),
      lot({ id: "d", status: "draft" }),
      lot({ id: "s", status: "scheduled" }),
    ]);
    expect(result).toMatchObject({ state: "final", lotCount: 1, soldCount: 1 });
  });

  it("leaves out a lot whose result is still open: not sold, not unsold, no price in a total", () => {
    const result = summarise([
      lot({ id: "a" }),
      lot({ id: "p", currentPrice: "5000.00", hasWinner: true, resultPending: true }),
      lot({ id: "q", currentPrice: "7000.00", hasWinner: false, resultPending: true }),
    ]);
    expect(result).toMatchObject({
      state: "final",
      lotCount: 1,
      soldCount: 1,
      totalWithPremium: "120.00",
    });
  });

  it("reports the close of the last lot, including an extension", () => {
    const extended = new Date("2026-10-31T18:07:00Z");
    const result = summarise([lot({ id: "a" }), lot({ id: "b", extendedUntil: extended })]);
    expect(result).toMatchObject({ endedAt: extended.toISOString() });
  });

  it("ignores an extension earlier than the scheduled close", () => {
    const result = summarise([lot({ id: "a", extendedUntil: new Date("2026-10-31T10:00:00Z") })]);
    expect(result).toMatchObject({ endedAt: SALE_END.toISOString() });
  });

  it("falls back to the sale's end when no lot counts", () => {
    expect(summarise([])).toMatchObject({
      state: "final",
      lotCount: 0,
      endedAt: SALE_END.toISOString(),
    });
  });

  it("sums without floating point drift", () => {
    const cents = (l: SaleResultLot) => l.currentPrice;
    const result = summariseSaleResults({
      sale,
      now: NOW,
      withPremium: cents,
      lots: [lot({ id: "a", currentPrice: "0.10" }), lot({ id: "b", currentPrice: "0.20" })],
    });
    expect(result).toMatchObject({ totalWithPremium: "0.30" });
  });
});

describe("summariseSaleResults for an externally run sale", () => {
  const closed: Partial<SaleResultsSaleContext> = {
    status: "draft",
    externalState: "ended",
    externalResultsLanded: true,
  };
  const external = (id: string, sold: boolean) =>
    lot({ id, status: "draft", external: true, externalSold: sold, hasWinner: false });

  it("is final once the results have landed, counting the lots sold there", () => {
    const result = summarise([external("a", true), external("b", false)], closed);
    expect(result).toMatchObject({
      state: "final",
      lotCount: 2,
      soldCount: 1,
      totalWithPremium: null,
      topLot: null,
    });
  });

  it("never adds LAX prices into a total or a top lot, however many lots sold", () => {
    const result = summarise([external("a", true), external("b", true)], closed);
    expect(result).toMatchObject({ soldCount: 2, totalWithPremium: null, topLot: null });
  });

  it("is finalising while the auction is still live on ATG", () => {
    const result = summarise([external("a", false)], { ...closed, externalState: "live" });
    expect(result).toBeNull();
    const pending = summarise([external("a", false)], {
      status: "ended",
      externalState: "live",
    });
    expect(pending).toEqual({ state: "finalising", pendingLotCount: 1 });
  });

  it("is finalising when the auction closed recently and no result has landed", () => {
    const result = summarise([external("a", false)], { ...closed, externalResultsLanded: false });
    expect(result).toEqual({ state: "finalising", pendingLotCount: 1 });
  });

  it("is final with nothing sold once the settling window has passed", () => {
    const old = new Date(NOW.getTime() - EXTERNAL_RESULTS_SETTLING_MS - 1000);
    const result = summarise([external("a", false)], {
      ...closed,
      externalResultsLanded: false,
      endTime: old,
    });
    expect(result).toMatchObject({ state: "final", lotCount: 1, soldCount: 0 });
  });
});

describe("summariseSaleResults top lots", () => {
  const priced = (id: string, price: string, lotNumber: number | null, more = {}) =>
    lot({ id, currentPrice: price, lotNumber, ...more });
  const topIds = (lots: SaleResultLot[], ctx: Partial<SaleResultsSaleContext> = {}) => {
    const result = summarise(lots, ctx);
    return result?.state === "final" ? result.topLots.map((l) => l.lotId) : null;
  };

  it("lists at most four sold lots, highest price including premium first", () => {
    const lots = [
      priced("a", "100.00", 1),
      priced("b", "900.00", 2),
      priced("c", "500.00", 3),
      priced("d", "700.00", 4),
      priced("e", "300.00", 5),
      priced("f", "800.00", 6),
    ];
    expect(TOP_RESULT_LOTS_PER_SALE).toBe(4);
    expect(topIds(lots)).toEqual(["b", "f", "d", "c"]);
  });

  it("carries the lot number, title, primary picture and premium-inclusive price", () => {
    const result = summarise([
      priced("a", "1000.00", 7, { title: "Estuary, Evening", images: ["k1", "k2"] }),
    ]);
    expect(result).toMatchObject({
      topLots: [
        {
          lotId: "a",
          lotNumber: 7,
          title: "Estuary, Evening",
          images: ["k1"],
          price: { amountMinor: 120000, currency: "GBP" },
        },
      ],
    });
  });

  it("breaks a tie by the lower lot number, whatever the input order", () => {
    const lots = [priced("x", "500.00", 9), priced("y", "500.00", 2), priced("z", "500.00", 5)];
    expect(topIds(lots)).toEqual(["y", "z", "x"]);
    expect(topIds([...lots].reverse())).toEqual(["y", "z", "x"]);
  });

  it("puts a tie with no lot number after numbered lots", () => {
    const lots = [priced("n", "500.00", null), priced("m", "500.00", 3)];
    expect(topIds(lots)).toEqual(["m", "n"]);
  });

  it("makes the top lot the first listed lot", () => {
    const result = summarise([priced("a", "500.00", 4), priced("b", "500.00", 1)]);
    expect(result).toMatchObject({ topLot: { lotId: "b", priceWithPremium: "600.00" } });
  });

  it("lists fewer than four when fewer sold, and none when nothing sold", () => {
    expect(topIds([priced("a", "100.00", 1), priced("b", "200.00", 2)])).toEqual(["b", "a"]);
    expect(topIds([lot({ id: "u", hasWinner: false })])).toEqual([]);
  });

  it("leaves out unsold, withdrawn and result-pending lots", () => {
    const lots = [
      priced("sold", "100.00", 1),
      priced("unsold", "900.00", 2, { hasWinner: false }),
      priced("withdrawn", "900.00", 3, { status: "cancelled" }),
      priced("pending", "900.00", 4, { resultPending: true }),
    ];
    expect(topIds(lots)).toEqual(["sold"]);
  });

  it("ranks the top price over every sold lot, listed or not", () => {
    const result = summarise([
      priced("hidden", "900.00", 1, { listable: false }),
      priced("shown", "100.00", 2),
    ]);
    expect(result).toMatchObject({
      topLot: { lotId: "hidden", priceWithPremium: "1080.00" },
      topLots: [{ lotId: "shown" }],
    });
  });

  it("leaves a lot that is not publicly listed out of the list but still counts it sold", () => {
    const result = summarise([
      priced("a", "100.00", 1),
      priced("b", "900.00", 2, { listable: false }),
    ]);
    expect(result).toMatchObject({ soldCount: 2, topLots: [{ lotId: "a" }] });
  });

  it("lists lots with no picture and an empty image list", () => {
    const result = summarise([priced("a", "100.00", 1)]);
    expect(result).toMatchObject({ topLots: [{ lotId: "a", images: [] }] });
  });

  it("lists a sale run on ATG without prices, by lot number, and marks it", () => {
    const ext = (id: string, lotNumber: number, sold: boolean) =>
      lot({
        id,
        lotNumber,
        currentPrice: "9999.00",
        status: "draft",
        external: true,
        externalSold: sold,
        hasWinner: false,
      });
    const result = summarise([ext("c", 3, true), ext("a", 1, true), ext("u", 2, false)], {
      status: "draft",
      externalState: "ended",
      externalResultsLanded: true,
    });
    expect(result).toMatchObject({
      soldAtLaxAuctions: true,
      totalWithPremium: null,
      topLot: null,
      topLots: [
        { lotId: "a", price: null },
        { lotId: "c", price: null },
      ],
    });
  });
});
