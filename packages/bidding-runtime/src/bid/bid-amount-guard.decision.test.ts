import type { BidAmountDecision } from "@auction/domain";
import { describe, expect, it } from "vitest";
import {
  type ConfirmLot,
  decideCeilingStage,
  decideConfirmStage,
} from "./bid-amount-guard.decision.js";

const large: BidAmountDecision = {
  kind: "large",
  reference: "5000.00",
  referenceKind: "estimate_high",
  factor: "10",
};
const above: BidAmountDecision = {
  kind: "above_ceiling",
  ceiling: "100000000.00",
  maxAllowed: null,
};
const atCeiling: BidAmountDecision = { kind: "lot_at_ceiling", ceiling: "100000000.00" };

describe("decideCeilingStage", () => {
  it("lets an amount through that is at or under the ceiling", () => {
    expect(decideCeilingStage({ kind: "ok" }, { absenteeReplay: false })).toEqual({
      type: "proceed",
    });
    expect(decideCeilingStage(large, { absenteeReplay: false })).toEqual({ type: "proceed" });
  });

  it("refuses an amount above the ceiling, with no way past it", () => {
    expect(decideCeilingStage(above, { absenteeReplay: false })).toEqual({
      type: "refuse",
      decision: above,
    });
  });

  it("refuses a lot whose next bid is already above the ceiling", () => {
    expect(decideCeilingStage(atCeiling, { absenteeReplay: false })).toEqual({
      type: "refuse",
      decision: atCeiling,
    });
  });

  it("caps an absentee maximum above the ceiling at replay", () => {
    expect(decideCeilingStage(above, { absenteeReplay: true })).toEqual({
      type: "cap_maximum",
      ceiling: "100000000.00",
    });
  });

  it("still refuses a replay when the next bid itself is above the ceiling", () => {
    expect(decideCeilingStage(atCeiling, { absenteeReplay: true })).toEqual({
      type: "refuse",
      decision: atCeiling,
    });
  });
});

describe("decideConfirmStage", () => {
  const base = {
    mode: "enforce" as const,
    evidence: { kind: "none" } as const,
    absenteeReplay: false,
    lot: { auctionType: "english", buyNowPrice: null } as ConfirmLot,
    committed: "56000.00",
  };

  it("needs nothing for an amount that is not large, and ignores a token sent with it", () => {
    expect(decideConfirmStage({ ...base, decision: { kind: "ok" } })).toEqual({ type: "proceed" });
    expect(
      decideConfirmStage({
        ...base,
        decision: { kind: "ok" },
        evidence: { kind: "valid", tokenId: "t" },
      }),
    ).toEqual({ type: "proceed" });
  });

  it("asks for a confirmation when a large amount comes with no token", () => {
    expect(decideConfirmStage({ ...base, decision: large })).toEqual({
      type: "require_confirmation",
      large,
      rejected: null,
    });
  });

  it("asks again, saying why, when the token was not accepted", () => {
    expect(
      decideConfirmStage({
        ...base,
        decision: large,
        evidence: { kind: "invalid", reason: "expired" },
      }),
    ).toEqual({ type: "require_confirmation", large, rejected: "expired" });
  });

  it("accepts a valid token", () => {
    expect(
      decideConfirmStage({
        ...base,
        decision: large,
        evidence: { kind: "valid", tokenId: "t-1" },
      }),
    ).toEqual({ type: "accept_confirmation", large, tokenId: "t-1" });
  });

  it("in shadow mode only counts what it would have asked, whatever the request carries", () => {
    for (const evidence of [
      { kind: "none" },
      { kind: "valid", tokenId: "t" },
      { kind: "invalid", reason: "amount" },
    ] as const) {
      expect(decideConfirmStage({ ...base, mode: "shadow", decision: large, evidence })).toEqual({
        type: "shadow_would_confirm",
        large,
      });
    }
  });

  it("never asks about an absentee replay or a Dutch lot", () => {
    expect(decideConfirmStage({ ...base, decision: large, absenteeReplay: true })).toEqual({
      type: "proceed",
    });
    expect(
      decideConfirmStage({
        ...base,
        decision: large,
        lot: { auctionType: "dutch", buyNowPrice: null },
      }),
    ).toEqual({ type: "proceed" });
  });

  describe("buy-it-now", () => {
    const buyNowLot = { auctionType: "buy_it_now", buyNowPrice: "56000.00" } as const;

    it("never asks for an amount equal to the buy-now price, in either mode", () => {
      for (const mode of ["enforce", "shadow"] as const) {
        expect(decideConfirmStage({ ...base, mode, decision: large, lot: buyNowLot })).toEqual({
          type: "proceed",
        });
      }
    });

    it("compares as money, not text", () => {
      expect(
        decideConfirmStage({
          ...base,
          decision: large,
          lot: { ...buyNowLot, buyNowPrice: "56000" },
        }),
      ).toEqual({ type: "proceed" });
    });

    it("still asks for any other large amount on a buy-it-now lot", () => {
      expect(
        decideConfirmStage({ ...base, decision: large, lot: buyNowLot, committed: "60000.00" }),
      ).toMatchObject({ type: "require_confirmation" });
      expect(
        decideConfirmStage({ ...base, decision: large, lot: { ...buyNowLot, buyNowPrice: null } }),
      ).toMatchObject({ type: "require_confirmation" });
    });

    it("does not exempt the buy-now price on a lot that is not buy-it-now", () => {
      expect(
        decideConfirmStage({
          ...base,
          decision: large,
          lot: { ...buyNowLot, auctionType: "english" },
        }),
      ).toMatchObject({ type: "require_confirmation" });
    });
  });

  it("takes nothing from the ceiling decisions", () => {
    expect(decideConfirmStage({ ...base, decision: above })).toEqual({ type: "proceed" });
  });
});
