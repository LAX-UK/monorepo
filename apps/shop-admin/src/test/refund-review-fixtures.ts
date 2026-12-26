import type { AdminPayoutRefundReview } from "@auction/shop-contracts";

/** A payout and the refunds on it, as the review API sends them, for tests and screenshots. */
export const PAYOUT_ID = "0f8b2c4e-1111-4222-8333-444455556666";
export const ORDER_ID = "7d6c5b4a-1111-4222-8333-444455556666";

type Adjustment = AdminPayoutRefundReview["adjustments"][number];

export function adjustment(over: Partial<Adjustment> = {}): Adjustment {
  return {
    adjustmentId: "a1000000-1111-4222-8333-444455556666",
    version: 2,
    refundId: "b1000000-1111-4222-8333-444455556666",
    status: "to_review",
    sharePence: 6_000,
    refundPence: 6_000,
    purpose: "item",
    reason: "damaged_in_transit",
    refundedAt: "2026-12-14T10:30:00.000Z",
    defaultSplit: { artistPence: 6_000, deliveryPence: 0, goodwillPence: 0 },
    split: null,
    reopenedReason: null,
    reviewedByName: null,
    reviewedAt: null,
    note: null,
    ...over,
  };
}

export function review(over: Partial<AdminPayoutRefundReview> = {}): AdminPayoutRefundReview {
  return {
    payoutId: PAYOUT_ID,
    payoutVersion: 3,
    status: "pending_refund_period",
    payeeName: "Mira Hale",
    orderId: ORDER_ID,
    orderReference: "LAX-S-10432",
    itemLabel: "Harbour Print · 12/50",
    grossPence: 40_000,
    deductionsPence: 0,
    refundedPence: 0,
    netPence: 40_000,
    payoutDueAt: "2026-12-18T09:00:00.000Z",
    paidAt: null,
    possessionRecorded: true,
    disputeOpen: false,
    artistRoomPence: 40_000,
    holds: ["Refund review"],
    adjustments: [adjustment()],
    ...over,
  };
}

/** A refund made in the Stripe dashboard: nothing records what it was for, so no split is proposed. */
export const notStatedAdjustment = adjustment({
  purpose: "not_stated",
  reason: null,
  defaultSplit: null,
});
