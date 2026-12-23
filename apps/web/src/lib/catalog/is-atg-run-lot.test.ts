import { describe, expect, it } from "vitest";
import { isAtgRunLot } from "./is-atg-run-lot";

describe("isAtgRunLot", () => {
  it("is true for a lot carrying its ATG sale state, whatever the state", () => {
    expect(isAtgRunLot({ atgSaleState: "live" })).toBe(true);
    expect(isAtgRunLot({ atgSaleState: "ended" })).toBe(true);
  });

  it("is false for a lot without the tag", () => {
    expect(isAtgRunLot({})).toBe(false);
    expect(isAtgRunLot({ atgSaleState: undefined })).toBe(false);
  });
});
