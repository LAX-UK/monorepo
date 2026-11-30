import { describe, expect, it } from "vitest";
import { atgLotFactsOf, atgLotResult, atgLotResultIn } from "./atg-lot-result";

describe("atgLotResult", () => {
  it("is null for a lot LAX runs itself", () => {
    expect(atgLotResult({})).toBeNull();
  });

  it("in a running sale says only whether ATG has ended the lot", () => {
    expect(atgLotResult({ atgSaleState: "live" })).toEqual({ kind: "open" });
    expect(atgLotResult({ atgSaleState: "live", atgClosed: false })).toEqual({ kind: "open" });
    expect(atgLotResult({ atgSaleState: "live", atgClosed: true })).toEqual({ kind: "closed" });
  });

  it("never reads a result before the auction is closed", () => {
    expect(
      atgLotResult({
        atgSaleState: "live",
        atgClosed: true,
        atgSold: true,
        atgHammerPrice: "1.00",
      }),
    ).toEqual({ kind: "closed" });
  });

  it("in a closed sale gives the hammer of a sold lot and nothing for an unsold one", () => {
    expect(
      atgLotResult({ atgSaleState: "ended", atgSold: true, atgHammerPrice: "9200.00" }),
    ).toEqual({ kind: "sold", hammerPrice: "9200.00" });
    expect(atgLotResult({ atgSaleState: "ended", atgSold: true })).toEqual({
      kind: "sold",
      hammerPrice: null,
    });
    expect(atgLotResult({ atgSaleState: "ended", atgSold: false, atgHammerPrice: "5.00" })).toEqual(
      {
        kind: "not_sold",
      },
    );
    expect(atgLotResult({ atgSaleState: "ended" })).toEqual({ kind: "closed" });
  });
});

describe("atgLotResultIn", () => {
  it("is open while the sale runs and the lot has no tags", () => {
    expect(atgLotResultIn({}, "before")).toEqual({ kind: "open" });
    expect(atgLotResultIn({}, "live")).toEqual({ kind: "open" });
    expect(atgLotResultIn({}, "closing")).toEqual({ kind: "open" });
  });

  it("follows what ATG has said of the lot while the sale runs", () => {
    expect(atgLotResultIn({ atgClosed: true }, "closing")).toEqual({ kind: "closed" });
    expect(atgLotResultIn({ atgSaleState: "live", atgClosed: false }, "closing")).toEqual({
      kind: "open",
    });
  });

  it("reads an untagged or open lot as closed, not live, once ATG has ended every lot", () => {
    expect(atgLotResultIn({}, "finished")).toEqual({ kind: "closed" });
    expect(atgLotResultIn({ atgSaleState: "live", atgClosed: false }, "finished")).toEqual({
      kind: "closed",
    });
    expect(atgLotResultIn({ atgClosed: true }, "finished")).toEqual({ kind: "closed" });
  });

  it("never gives a result before the auction is closed", () => {
    expect(
      atgLotResultIn({ atgClosed: true, atgSold: true, atgHammerPrice: "1.00" }, "finished"),
    ).toEqual({ kind: "closed" });
  });

  it("never guesses a result for an untagged lot of a closed sale", () => {
    expect(atgLotResultIn({}, "ended")).toEqual({ kind: "closed" });
  });

  it("gives a decided lot of a closed sale its result", () => {
    expect(atgLotResultIn({ atgSold: false }, "ended")).toEqual({ kind: "not_sold" });
    expect(atgLotResultIn({ atgSold: true, atgHammerPrice: "9200.00" }, "ended")).toEqual({
      kind: "sold",
      hammerPrice: "9200.00",
    });
  });

  it("reads a lot still open at close (no sold flag) as closed, never not sold", () => {
    expect(atgLotResultIn({ atgSaleState: "ended", atgClosed: true }, "ended")).toEqual({
      kind: "closed",
    });
  });
});

describe("atgLotFactsOf", () => {
  it("keeps only the ATG tags that are set", () => {
    expect(atgLotFactsOf({ atgSaleState: "live", atgClosed: false })).toEqual({
      atgSaleState: "live",
      atgClosed: false,
    });
    expect(atgLotFactsOf({})).toEqual({});
  });
});
