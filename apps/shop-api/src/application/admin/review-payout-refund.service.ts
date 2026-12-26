import { type RefundReviewResult, SHOP_API_ERROR_CODES } from "@auction/shop-contracts";
import {
  type RefundReviewPlan,
  type ReviewRefusalKind,
  describeRefundReview,
  planRefundReview,
} from "../../domain/refund-review.js";
import type { RefundSplit } from "../../domain/refund-split.js";
import { ShopApiError, notFound } from "../../errors/shop-api-error.js";
import type {
  PayoutOutcome,
  PayoutRefundReviewRepository,
} from "../ports/payout-refund-review.repository.js";
import type { ShopAdminAuditWriter } from "../ports/shop-admin-audit.writer.js";

export const REFUND_REVIEW_CAPABILITY = "payout.mark_paid";

export type ReviewPayoutRefundCommand = {
  payoutId: string;
  payoutVersion: number;
  adjustments: readonly ({ adjustmentId: string; version: number } & RefundSplit)[];
  note?: string;
  actorSubjectId: string;
  now?: Date;
};

const REFUSAL_STATUS: Record<ReviewRefusalKind, { code: string; status: number }> = {
  figures_changed: { code: SHOP_API_ERROR_CODES.FIGURES_CHANGED, status: 409 },
  not_reviewable: { code: SHOP_API_ERROR_CODES.CONFLICT, status: 409 },
  invalid: { code: SHOP_API_ERROR_CODES.VALIDATION, status: 400 },
};

function refusal(plan: Extract<RefundReviewPlan, { ok: false }>): ShopApiError {
  const { code, status } = REFUSAL_STATUS[plan.kind];
  return new ShopApiError(code as never, plan.message, status);
}

function outcomeOf(
  plan: Extract<RefundReviewPlan, { ok: true }>,
  payout: { blockedReason: string | null },
): PayoutOutcome {
  if (!plan.rewritesNet) {
    if (plan.owedBackPence > 0) return { kind: "owed_back" };
    return payout.blockedReason === "clawback" ? { kind: "recheck_owed_back" } : { kind: "none" };
  }
  return plan.cancelsPayout ? { kind: "cancel" } : { kind: "rewrite_net" };
}

/**
 * Finance's review of the refunds waiting on one artist payout: confirms (or changes, with a
 * reason) how much of each comes off the artist and how much LAX bears, which releases the
 * refund hold. The caller has already checked the staff capability and a recent sign-in, and runs
 * this in one transaction, so a refusal anywhere saves nothing. Rules are in `planRefundReview`;
 * this orders the steps and records them (adjustment audit, and one entry on the order's timeline).
 *
 * A payout already paid is reviewed like any other, but its net stays as it was paid: an artist
 * part above the recovery threshold marks it owed back for staff to recover by hand.
 */
export async function reviewPayoutRefund(
  deps: { repository: PayoutRefundReviewRepository; audit: ShopAdminAuditWriter },
  command: ReviewPayoutRefundCommand,
): Promise<RefundReviewResult> {
  const now = command.now ?? new Date();
  const { repository, audit } = deps;

  const payout = await repository.lockPayout(command.payoutId);
  if (!payout) throw notFound("Payout");
  const open = await repository.openAdjustments(command.payoutId);

  const plan = planRefundReview(payout, open, {
    payoutVersion: command.payoutVersion,
    adjustments: command.adjustments,
    note: command.note,
  });
  if (!plan.ok) throw refusal(plan);

  const saved = await repository.markReviewed({
    reviews: plan.adjustments.map((row) => ({
      adjustmentId: row.adjustmentId,
      version: open.find((o) => o.adjustmentId === row.adjustmentId)?.version ?? 0,
      split: row.split,
    })),
    note: plan.note,
    reviewerSubjectId: command.actorSubjectId,
    now,
  });
  if (!saved) {
    throw refusal({
      ok: false,
      kind: "figures_changed",
      message: "This payout changed while you were reviewing it",
    });
  }
  const outcome = outcomeOf(plan, payout);
  await repository.applyOutcome(payout.payoutId, outcome);

  for (const row of plan.adjustments) {
    const before = open.find((o) => o.adjustmentId === row.adjustmentId);
    await audit.append({
      actorSubjectId: command.actorSubjectId,
      capability: REFUND_REVIEW_CAPABILITY,
      action: "refund_adjustment.reviewed",
      targetType: "shop_payout_refund_adjustment",
      targetId: row.adjustmentId,
      beforeJson: {
        status: "to_review",
        refundId: before?.refundId ?? null,
        payoutId: payout.payoutId,
        sharePence: before?.sharePence ?? null,
        default: before?.defaultSplit ?? null,
      },
      afterJson: {
        status: "reviewed",
        refundId: before?.refundId ?? null,
        payoutId: payout.payoutId,
        split: row.split,
        changed: row.changed,
        ...(plan.note ? { note: plan.note } : {}),
      },
    });
  }

  const laxPence = plan.totals.deliveryPence + plan.totals.goodwillPence;
  // The order's timeline reads entries aimed at the order: the sentence is kept as written.
  await audit.append({
    actorSubjectId: command.actorSubjectId,
    capability: REFUND_REVIEW_CAPABILITY,
    action: "refund_reviewed",
    targetType: "shop_order",
    targetId: payout.orderId,
    afterJson: {
      summary: describeRefundReview({
        payeeName: payout.payeeName,
        artistPence: plan.totals.artistPence,
        laxPence,
        note: plan.note,
      }),
      payoutId: payout.payoutId,
      payeeName: payout.payeeName,
      artistPence: plan.totals.artistPence,
      laxPence,
      deliveryPence: plan.totals.deliveryPence,
      goodwillPence: plan.totals.goodwillPence,
      changed: plan.changed,
      ...(plan.note ? { note: plan.note } : {}),
      payoutCancelled: outcome.kind === "cancel",
      ...(outcome.kind === "owed_back" ? { owedBackPence: plan.owedBackPence } : {}),
    },
  });

  const after = await repository.payoutAfterReview(payout.payoutId);
  return {
    payoutId: payout.payoutId,
    status: after.status,
    refundedPence: after.refundedPence,
    netPence: after.netPence,
    cancelled: outcome.kind === "cancel",
    owedBack: outcome.kind === "owed_back",
    held: after.held,
  };
}
