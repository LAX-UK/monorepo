import { describe, expect, it } from "vitest";
import type { AtgRemoteLot, AtgSaleResult } from "./atg-gateway.js";
import { mergeSaleResults } from "./atg-merge-sale-results.js";

const lot = (atgLotId: string, over: Partial<AtgRemoteLot> = {}): AtgRemoteLot => ({
  atgLotId,
  lotNumber: null,
  status: 2,
  sold: false,
  hammerPrice: null,
  currentMaxBid: null,
  numberOfBids: 0,
  winningBidderId: null,
  endTimeUtc: null,
  ...over,
});

const result = (over: Partial<AtgSaleResult> = {}): AtgSaleResult => ({
  atgLotId: "a",
  lotNumber: null,
  lotStatus: "Sold",
  numberOfBids: 4,
  paddleNumber: "101",
  hammerPrice: 1200,
  totalHammerPrice: 1200,
  endTimeUtc: null,
  ...over,
});

describe("mergeSaleResults", () => {
  it("marks a lot sold when only the results say so", () => {
    const [merged] = mergeSaleResults([lot("a")], [result()]);
    expect(merged).toMatchObject({ sold: true, hammerPrice: 1200, numberOfBids: 4 });
  });

  it("keeps a lot sold that only the lot list reports sold", () => {
    const [merged] = mergeSaleResults(
      [lot("a", { sold: true, hammerPrice: 900, numberOfBids: 2 })],
      [],
    );
    expect(merged).toMatchObject({ sold: true, hammerPrice: 900, numberOfBids: 2 });
  });

  it("never un-sells a lot because the results say not sold", () => {
    const [merged] = mergeSaleResults(
      [lot("a", { sold: true, hammerPrice: 900 })],
      [result({ lotStatus: "NotSold", hammerPrice: null, numberOfBids: null })],
    );
    expect(merged).toMatchObject({ sold: true, hammerPrice: 900 });
  });

  it("leaves an unsold lot unsold when the results say not sold", () => {
    const [merged] = mergeSaleResults([lot("a")], [result({ lotStatus: "NotSold" })]);
    expect(merged?.sold).toBe(false);
  });

  it("prefers the results hammer and bid count, falling back to the lot list", () => {
    const lots = [
      lot("a", { sold: true, hammerPrice: 900, numberOfBids: 2 }),
      lot("b", { sold: true, hammerPrice: 500, numberOfBids: 3 }),
    ];
    const [a, b] = mergeSaleResults(lots, [
      result({ atgLotId: "a", hammerPrice: 1000, numberOfBids: 6 }),
      result({ atgLotId: "b", hammerPrice: null, numberOfBids: null }),
    ]);
    expect(a).toMatchObject({ hammerPrice: 1000, numberOfBids: 6 });
    expect(b).toMatchObject({ hammerPrice: 500, numberOfBids: 3 });
  });

  it("matches by lot number when the result has no lot id and the number is unique", () => {
    const lots = [lot("a", { lotNumber: "1" }), lot("b", { lotNumber: "2" })];
    const merged = mergeSaleResults(lots, [result({ atgLotId: null, lotNumber: "2" })]);
    expect(merged.map((l) => l.sold)).toEqual([false, true]);
  });

  it("does not match by lot number when the number is shared by lots", () => {
    const lots = [lot("a", { lotNumber: "1" }), lot("b", { lotNumber: "1" })];
    const merged = mergeSaleResults(lots, [result({ atgLotId: null, lotNumber: "1" })]);
    expect(merged.map((l) => l.sold)).toEqual([false, false]);
  });

  it("does not match a result with neither lot id nor lot number", () => {
    const merged = mergeSaleResults([lot("a")], [result({ atgLotId: null, lotNumber: null })]);
    expect(merged[0]?.sold).toBe(false);
  });

  it("ignores a result for a lot that is not in the lot list", () => {
    const lots = [lot("a")];
    expect(mergeSaleResults(lots, [result({ atgLotId: "unknown" })])).toEqual(lots);
  });

  it("lets a sold row win when a lot appears twice in the results", () => {
    const [merged] = mergeSaleResults(
      [lot("a")],
      [result({ lotStatus: "NotSold", hammerPrice: null }), result()],
    );
    expect(merged).toMatchObject({ sold: true, hammerPrice: 1200 });
  });

  it("does not mutate its input", () => {
    const lots = [lot("a")];
    mergeSaleResults(lots, [result()]);
    expect(lots[0]?.sold).toBe(false);
  });
});
