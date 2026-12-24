import { describe, expect, it, vi } from "vitest";
import { BidError } from "../bid-error.js";
import { BidPrePlacementValidator } from "./bid-pre-placement.validator.js";

const input = {
  placedByUserId: "user-1",
  buyerLegalEntityId: "le-1",
  lotId: "lot-1",
  amount: 56_000,
  largeBidConfirmation: "tok",
  amountChannel: "auto_bid" as const,
};

describe("BidPrePlacementValidator with the amount guard", () => {
  const guard = (assertBeforeTransaction: () => Promise<void>) => ({
    assertBeforeTransaction: vi.fn(assertBeforeTransaction),
    assessInTransaction: vi.fn(),
    confirmInTransaction: vi.fn(),
  });

  it("hands the placement to the guard and lets it through", async () => {
    const g = guard(async () => undefined);
    const result = await new BidPrePlacementValidator(null, null, null, g).validate(input);
    expect(result.isOk()).toBe(true);
    expect(g.assertBeforeTransaction).toHaveBeenCalledWith(input);
  });

  it("returns the guard's refusal as the bid's refusal", async () => {
    const g = guard(async () => {
      throw new BidError("above", 400, "bid_above_ceiling", { ceiling: "100000000.00" });
    });
    const result = await new BidPrePlacementValidator(null, null, null, g).validate(input);
    expect(result._unsafeUnwrapErr()).toMatchObject({
      status: 400,
      code: "bid_above_ceiling",
      details: { ceiling: "100000000.00" },
    });
  });

  it("lets an unexpected failure through as a failure, not a refusal", async () => {
    const g = guard(async () => {
      throw new Error("database down");
    });
    await expect(new BidPrePlacementValidator(null, null, null, g).validate(input)).rejects.toThrow(
      "database down",
    );
  });

  it("runs the guard after the eligibility checks, so their answers come first", async () => {
    const g = guard(async () => undefined);
    const eligibility = {
      assertCanPlaceBid: vi.fn(async () => {
        const { err } = await import("neverthrow");
        return err(new BidError("not eligible", 403, "kyc_required"));
      }),
    };
    const result = await new BidPrePlacementValidator(null, null, eligibility, g).validate(input);
    expect(result._unsafeUnwrapErr().code).toBe("kyc_required");
    expect(g.assertBeforeTransaction).not.toHaveBeenCalled();
  });
});
