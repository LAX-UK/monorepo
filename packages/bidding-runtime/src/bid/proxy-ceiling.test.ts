import { describe, expect, it } from "vitest";
import type { BidderCeilingState } from "./proxy-auto-bid.resolver.js";
import { clampStatesToCeiling } from "./proxy-ceiling.js";

const state = (bidderId: string, ceiling: string): BidderCeilingState => ({
  bidderId,
  buyerLegalEntityId: `le-${bidderId}`,
  ceiling,
  autoBidStepAmount: null,
  ceilingSetAt: null,
});

describe("clampStatesToCeiling", () => {
  it("lowers a maximum above the ceiling to the ceiling, and leaves the rest", () => {
    const clamped = clampStatesToCeiling(
      [state("a", "250000000.00"), state("b", "100000000.00"), state("c", "5000.00")],
      "100000000.00",
    );
    expect(clamped.map((s) => s.ceiling)).toEqual(["100000000.00", "100000000.00", "5000.00"]);
  });

  it("does not change the states it was given", () => {
    const states = [state("a", "250000000.00")];
    clampStatesToCeiling(states, "100000000.00");
    expect(states[0]?.ceiling).toBe("250000000.00");
  });

  it("changes nothing without a ceiling", () => {
    const states = [state("a", "250000000.00")];
    expect(clampStatesToCeiling(states, null)).toBe(states);
  });
});
