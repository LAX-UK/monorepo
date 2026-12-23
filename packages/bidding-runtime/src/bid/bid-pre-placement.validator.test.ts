import type { SaleDeliveryMode } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { BidPrePlacementValidator } from "./bid-pre-placement.validator.js";

const base = { placedByUserId: "u1", buyerLegalEntityId: "le-1", lotId: "lot-1", amount: 100 };

function validator(mode: SaleDeliveryMode | null) {
  return new BidPrePlacementValidator({ findSaleModeForLot: vi.fn(async () => mode) }, null, null);
}

describe("BidPrePlacementValidator on a sale that takes no web bids", () => {
  it("refuses a member's online bid", async () => {
    const result = await validator("onsite").validate(base);
    expect(result.isErr() && result.error.message).toBe("Lot is not accepting bids");
  });

  it("refuses an online maximum, however it is dressed", async () => {
    const result = await validator("onsite").validate({
      ...base,
      maxAutoBidAmount: 500,
      placement: { placedVia: "web" },
    } as never);
    expect(result.isErr()).toBe(true);
  });

  it.each(["telephone", "absentee", "saleroom"] as const)(
    "lets the operator place a %s bid",
    async (placedVia) => {
      const result = await validator("onsite").validate({
        ...base,
        placement: { placedVia },
      } as never);
      expect(result.isOk()).toBe(true);
    },
  );
});

describe.each(["online", "hybrid"] as const)("on a %s sale", (mode) => {
  it("lets a member's online bid through", async () => {
    expect((await validator(mode).validate(base)).isOk()).toBe(true);
  });
});
