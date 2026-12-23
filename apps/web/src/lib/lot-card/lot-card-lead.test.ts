import { describe, expect, it } from "vitest";
import { lotCardLeadsWithResult } from "./lot-card-lead";

describe("lotCardLeadsWithResult", () => {
  it("is true only for a sold lot run on ATG", () => {
    expect(lotCardLeadsWithResult({ label: "Sold", external: true })).toBe(true);
    expect(lotCardLeadsWithResult({ label: "Sold for" })).toBe(false);
    expect(lotCardLeadsWithResult({ label: "Result", external: true })).toBe(false);
    expect(lotCardLeadsWithResult({ label: "Bidding", external: true })).toBe(false);
  });
});
