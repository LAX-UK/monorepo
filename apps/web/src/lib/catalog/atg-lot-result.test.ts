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
  it("never guesses a result for an untagged lot of a closed sale", () => {
    expect(atgLotResultIn({}, true)).not.toMatchObject({ kind: "not_sold" });
  });

  it("reads an untagged lot against its sale", () => {
    expect(atgLotResultIn({}, false)).toEqual({ kind: "open" });
    expect(atgLotResultIn({}, true)).toEqual({ kind: "closed" });
    expect(atgLotResultIn({ atgSold: false }, true)).toEqual({ kind: "not_sold" });
    expect(atgLotResultIn({ atgClosed: true }, false)).toEqual({ kind: "closed" });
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
