import { describe, expect, it } from "vitest";
import {
  type BackfillPayoutFacts,
  type BackfillRefundFacts,
  type PayoutBackfillOutcome,
  countBackfillOutcomes,
  isBackfillCandidate,
  otherPayoutRows,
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

  it("hands the refunds that touch the payout to the settlement code, in order", () => {
    const plan = planPayoutBackfill(
      payout({
        refunds: [
          refund({ id: "a", status: "succeeded" }),
          refund({ id: "b", status: "failed" }),
          refund({ id: "c", status: "pending" }),
        ],
      }),
    );
    expect(plan.refundIdsToReconcile).toEqual(["a", "b", "c"]);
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
    expect(plan.refundIdsToReconcile).toEqual(["whole-order", "this-item"]);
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
    expect(plan.refundIdsToReconcile).toEqual(["new"]);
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

  const outcome = (overrides: Partial<PayoutBackfillOutcome> = {}): PayoutBackfillOutcome => ({
    payoutId: "payout-1",
    plan: planPayoutBackfill(payout()),
    created: [],
    flag: "possession_block_restored",
    periodSet: false,
    ...overrides,
  });

  it("counts the rows that were written, not the refunds that were handed over", () => {
    // Scenario: a refund was handed over but nothing was written (a LAX payout, or no share).
    const counts = countBackfillOutcomes([outcome({ plan: planPayoutBackfill(payout()) })]);
    expect(counts).toMatchObject({
      payouts: 1,
      adjustmentsToReview: 0,
      adjustmentsRefundFailed: 0,
      adjustmentsWaitingForRefund: 0,
      adjustmentsOnOtherPayouts: 0,
      possessionBlockRestored: 1,
    });
  });

  it("counts rows written on the order's other payouts, and how many payouts they reached", () => {
    const counts = countBackfillOutcomes([
      outcome({
        created: [
          { payoutId: "payout-1", status: "to_review" },
          { payoutId: "payout-2", status: "to_review" },
          { payoutId: "payout-3", status: "refund_failed" },
          { payoutId: "payout-3", status: "waiting_for_refund" },
        ],
      }),
    ]);
    expect(counts).toMatchObject({
      payouts: 1,
      adjustmentsToReview: 2,
      adjustmentsRefundFailed: 1,
      adjustmentsWaitingForRefund: 1,
      adjustmentsOnOtherPayouts: 3,
      otherPayoutsReached: 2,
    });
  });

  it("does not count a second flagged payout of the order as an other payout reached", () => {
    const counts = countBackfillOutcomes([
      outcome({
        created: [
          { payoutId: "payout-1", status: "to_review" },
          { payoutId: "payout-2", status: "to_review" },
        ],
      }),
      outcome({ payoutId: "payout-2", flag: "block_cleared", created: [] }),
    ]);
    expect(counts.payouts).toBe(2);
    expect(counts.adjustmentsOnOtherPayouts).toBe(1);
    expect(counts.otherPayoutsReached).toBe(0);
    expect(counts.blockCleared).toBe(1);
  });

  it("groups rows on other payouts by payout", () => {
    const rows = otherPayoutRows(
      outcome({
        created: [
          { payoutId: "payout-1", status: "to_review" },
          { payoutId: "payout-2", status: "to_review" },
          { payoutId: "payout-2", status: "refund_failed" },
        ],
      }),
    );
    expect([...rows]).toEqual([["payout-2", 2]]);
  });

  it("counts outcomes without naming anyone", () => {
    const counts = countBackfillOutcomes([
      outcome({
        plan: planPayoutBackfill(
          payout({ refunds: [refund({ id: "a" }), refund({ id: "b", status: "failed" })] }),
        ),
        created: [
          { payoutId: "payout-1", status: "to_review" },
          { payoutId: "payout-1", status: "refund_failed" },
        ],
      }),
      outcome({
        payoutId: "payout-2",
        plan: planPayoutBackfill(
          payout({
            id: "payout-2",
            possessionRecorded: true,
            orderRefundPeriodEndsAt: new Date("2026-12-01T00:00:00Z"),
            refunds: [refund({ id: "c", orderLineId: null, auditReason: "goodwill" })],
          }),
        ),
        created: [{ payoutId: "payout-2", status: "to_review" }],
        flag: "block_cleared",
        periodSet: true,
      }),
      outcome({ payoutId: "payout-3", flag: "replaced_by_refund" }),
    ]);
    expect(counts).toEqual({
      payouts: 3,
      adjustmentsToReview: 2,
      adjustmentsRefundFailed: 1,
      adjustmentsWaitingForRefund: 0,
      adjustmentsOnOtherPayouts: 0,
      otherPayoutsReached: 0,
      refundsMarkedGoodwill: 1,
      alreadyAdjusted: 0,
      possessionBlockRestored: 1,
      blockCleared: 1,
      cancelledByRefund: 1,
      periodSet: 1,
      periodMissing: 0,
    });
  });
});
