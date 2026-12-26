import { Value } from "@sinclair/typebox/value";
import { describe, expect, it } from "vitest";
import { AdminPayoutListItemSchema } from "./admin-list.js";
import { registerShopContractFormats } from "./contract-formats.js";
import { PortalPayoutSchema, PortalSaleStatementSchema } from "./portal-me.js";

registerShopContractFormats();

const payout = {
  payoutId: "11111111-1111-4111-8111-111111111111",
  grossPence: 40_000,
  deductionsPence: 0,
  netPence: 40_000,
  status: "due",
  payoutDueAt: "2026-12-18T00:00:00.000Z",
  paidAt: null,
};

describe("refunded fields on payouts", () => {
  it("still parses a payload from a shop-api that sends none", () => {
    expect(Value.Check(PortalPayoutSchema, payout)).toBe(true);
    expect(
      Value.Check(AdminPayoutListItemSchema, {
        ...payout,
        ownerPartyId: payout.payoutId,
        ownerDisplayName: "Artist",
        source: "order_line",
      }),
    ).toBe(true);
  });

  it("accepts a refunded amount and the reasons a payout is held when they are sent", () => {
    expect(Value.Check(PortalPayoutSchema, { ...payout, refundedPence: 6_000 })).toBe(true);
    expect(Value.Check(PortalPayoutSchema, { ...payout, refundedPence: 1.5 })).toBe(false);
    expect(
      Value.Check(AdminPayoutListItemSchema, {
        ...payout,
        ownerPartyId: payout.payoutId,
        ownerDisplayName: "Artist",
        source: "order_line",
        refundedPence: 6_000,
        holds: ["Refund review"],
      }),
    ).toBe(true);
  });

  it("accepts a flag that a refund is under review on a seller's payout", () => {
    expect(Value.Check(PortalPayoutSchema, { ...payout, refundUnderReview: true })).toBe(true);
    expect(Value.Check(PortalPayoutSchema, { ...payout, refundUnderReview: "yes" })).toBe(false);
  });

  it("accepts a flag that a refund cancelled a seller's payout, but does not require one", () => {
    expect(Value.Check(PortalPayoutSchema, { ...payout, cancelledByRefund: true })).toBe(true);
    expect(Value.Check(PortalPayoutSchema, { ...payout, cancelledByRefund: "yes" })).toBe(false);
    expect(Value.Check(PortalPayoutSchema, payout)).toBe(true);
  });

  it("accepts a refunded amount on a sale statement but does not require one", () => {
    const sale = {
      saleId: payout.payoutId,
      channel: "direct",
      artworkId: payout.payoutId,
      artworkSlug: "harbour-print",
      artworkTitle: "Harbour Print",
      editionNumber: 12,
      soldAt: "2026-12-01T00:00:00.000Z",
      grossPence: 40_000,
      feesPence: 0,
      netPence: 40_000,
      payoutId: payout.payoutId,
      payoutStatus: "due",
    };
    expect(Value.Check(PortalSaleStatementSchema, sale)).toBe(true);
    expect(Value.Check(PortalSaleStatementSchema, { ...sale, refundedPence: 6_000 })).toBe(true);
  });
});
