import { describe, expect, it } from "vitest";
import { payoutLineLabel, payoutLineNoteVisible } from "./payout-line-labels.js";

describe("payout line labels", () => {
  it("calls a recovery line Recovered from the seller to staff and Amount recovered to the seller", () => {
    expect(payoutLineLabel("recovery", "staff")).toBe("Recovered from the seller");
    expect(payoutLineLabel("recovery", "seller")).toBe("Amount recovered");
  });

  it("names the other kinds the same for both, and any unknown kind an adjustment", () => {
    expect(payoutLineLabel("refund", "seller")).toBe("Refund to a buyer");
    expect(payoutLineLabel("refund", "staff")).toBe("Refund to a buyer");
    expect(payoutLineLabel("mystery", "seller")).toBe("Adjustment");
  });

  it("never shows a seller the note of a recovery line", () => {
    expect(payoutLineNoteVisible("recovery", "seller")).toBe(false);
    expect(payoutLineNoteVisible("recovery", "staff")).toBe(true);
    expect(payoutLineNoteVisible("refund", "seller")).toBe(true);
  });
});
