import { describe, expect, it } from "vitest";
import {
  type BackfillPayoutFacts,
  type BackfillRefundFacts,
  countBackfillPlans,
  isBackfillCandidate,
  planPayoutBackfill,
  refundTouchesPayout,
} from "./refund-review-backfill.js";

const refund = (overrides: Partial<BackfillRefundFacts> = {}): BackfillRefundFacts => ({
  id: "refund-1",
  orderLineId: "line-1",
  status: "succeeded",
  purpose: "not_stated",
  auditReason: null,
  hasAdjustment: false,
  ...overrides,
});

const payout = (overrides: Partial<BackfillPayoutFacts> = {}): BackfillPayoutFacts => ({
  id: "payout-1",
  orderLineId: "line-1",
  status: "pending_refund_period",
  blockedReason: "refund_review",
  cancellationPeriodEndsAt: null,
  possessionRecorded: false,
  orderRefundPeriodEndsAt: null,
  refunds: [refund()],
  ...overrides,
});

describe("refund review backfill planning", () => {
  it("looks only at unpaid payouts held by the old flag", () => {
    expect(
      isBackfillCandidate({ status: "pending_refund_period", blockedReason: "refund_review" }),
    ).toBe(true);
    expect(isBackfillCandidate({ status: "due", blockedReason: "refund_review" })).toBe(true);
    expect(isBackfillCandidate({ status: "paid", blockedReason: "refund_review" })).toBe(false);
    expect(isBackfillCandidate({ status: "cancelled", blockedReason: "refund_review" })).toBe(
      false,
    );
    expect(isBackfillCandidate({ status: "due", blockedReason: "pending_possession" })).toBe(false);
    expect(isBackfillCandidate({ status: "due", blockedReason: null })).toBe(false);
  });

  it("starts each adjustment in the state of its refund", () => {
    const plan = planPayoutBackfill(
      payout({
        refunds: [
          refund({ id: "a", status: "succeeded" }),
          refund({ id: "b", status: "failed" }),
          refund({ id: "c", status: "pending" }),
        ],
      }),
    );
    expect(plan.adjustments).toEqual([
      { refundId: "a", status: "to_review" },
      { refundId: "b", status: "refund_failed" },
      { refundId: "c", status: "waiting_for_refund" },
    ]);
  });

  it("skips cancelled refunds, frames and refunds of another item", () => {
    const plan = planPayoutBackfill(
      payout({
        refunds: [
          refund({ id: "cancelled", status: "cancelled" }),
          refund({ id: "frame", purpose: "frame", orderLineId: null }),
          refund({ id: "other-item", orderLineId: "line-2" }),
          refund({ id: "whole-order", orderLineId: null }),
          refund({ id: "this-item" }),
        ],
      }),
    );
    expect(plan.adjustments.map((adjustment) => adjustment.refundId)).toEqual([
      "whole-order",
      "this-item",
    ]);
    expect(
      refundTouchesPayout(
        { orderLineId: null, purpose: "delivery", status: "succeeded" },
        "line-1",
      ),
    ).toBe(true);
  });

  it("leaves a refund that already has an adjustment alone", () => {
    const plan = planPayoutBackfill(
      payout({ refunds: [refund({ id: "done", hasAdjustment: true }), refund({ id: "new" })] }),
    );
    expect(plan.adjustments.map((adjustment) => adjustment.refundId)).toEqual(["new"]);
    expect(plan.alreadyAdjusted).toBe(1);
  });

  it("marks only an itemless refund given the reason goodwill as goodwill", () => {
    const plan = planPayoutBackfill(
      payout({
        refunds: [
          refund({ id: "gesture", orderLineId: null, auditReason: "goodwill" }),
          refund({ id: "item", auditReason: "goodwill" }),
          refund({ id: "damaged", orderLineId: null, auditReason: "damaged_in_transit" }),
          refund({ id: "dashboard", orderLineId: null, auditReason: null }),
          refund({ id: "typed", orderLineId: null, auditReason: "goodwill", purpose: "delivery" }),
        ],
      }),
    );
    expect(plan.goodwillRefundIds).toEqual(["gesture"]);
  });

  it("puts the delivery hold back while the item has not been handed over", () => {
    const plan = planPayoutBackfill(payout({ possessionRecorded: false }));
    expect(plan.blockedReasonAfter).toBe("pending_possession");
    expect(plan.setCancellationPeriod).toBe(false);
    expect(plan.periodMissing).toBe(false);
  });

  it("clears the block and sets the period from the order once the item is handed over", () => {
    const plan = planPayoutBackfill(
      payout({
        possessionRecorded: true,
        orderRefundPeriodEndsAt: new Date("2026-12-01T00:00:00Z"),
      }),
    );
    expect(plan.blockedReasonAfter).toBeNull();
    expect(plan.setCancellationPeriod).toBe(true);
  });

  it("keeps a period the payout already has, and reports one it cannot set", () => {
    const has = planPayoutBackfill(
      payout({
        possessionRecorded: true,
        cancellationPeriodEndsAt: new Date("2026-11-01T00:00:00Z"),
        orderRefundPeriodEndsAt: new Date("2026-12-01T00:00:00Z"),
      }),
    );
    expect(has.setCancellationPeriod).toBe(false);
    expect(has.periodMissing).toBe(false);
    const missing = planPayoutBackfill(payout({ possessionRecorded: true }));
    expect(missing.setCancellationPeriod).toBe(false);
    expect(missing.periodMissing).toBe(true);
  });

  it("counts plans without naming anyone", () => {
    const counts = countBackfillPlans([
      planPayoutBackfill(
        payout({ refunds: [refund({ id: "a" }), refund({ id: "b", status: "failed" })] }),
      ),
      planPayoutBackfill(
        payout({
          id: "payout-2",
          possessionRecorded: true,
          orderRefundPeriodEndsAt: new Date("2026-12-01T00:00:00Z"),
          refunds: [refund({ id: "c", orderLineId: null, auditReason: "goodwill" })],
        }),
      ),
    ]);
    expect(counts).toEqual({
      payouts: 2,
      adjustmentsToReview: 2,
      adjustmentsRefundFailed: 1,
      adjustmentsWaitingForRefund: 0,
      refundsMarkedGoodwill: 1,
      alreadyAdjusted: 0,
      possessionBlockRestored: 1,
      blockCleared: 1,
      periodSet: 1,
      periodMissing: 0,
    });
  });
});
