import {
  REFUND_REVIEW_FIGURES_CHANGED_MESSAGE,
  REFUND_REVIEW_NOTE_MAX_LENGTH,
  REFUND_REVIEW_NOTE_REQUIRED_MESSAGE,
  refundReviewItemPartMessage,
  refundReviewSplitMessage,
} from "@auction/shop-contracts";
import { type RefundSplit, owesBackAfterPayout } from "./refund-split.js";

/*
 * The rules of finance's review of a refund on an artist's payout
 * (docs/design/shop-partial-refund-review.md, D4, D8, D11, D12). Pure: no database, no clock.
 */

export type ReviewablePayout = {
  status: string;
  version: number;
  /** `shop_payout_ledger.blocked_reason`. */
  blockedReason: string | null;
  grossPence: number;
  deductionsPence: number;
  /** What is already off the net. A paid payout's figure is never rewritten, so it stays as it was paid. */
  refundedPence: number;
  /** Artist parts of every reviewed and applied adjustment, including any not reflected in `refundedPence`. */
  reviewedArtistPence: number;
};

/** A refund waiting for review, as the reviewer was shown it. */
export type OpenAdjustment = {
  adjustmentId: string;
  version: number;
  sharePence: number;
  /** The split the rules proposed; null when the refund's purpose was never stated. */
  defaultSplit: RefundSplit | null;
};

export type SubmittedReview = {
  payoutVersion: number;
  adjustments: readonly ({ adjustmentId: string; version: number } & RefundSplit)[];
  note: string | undefined;
};

export type ReviewRefusalKind = "figures_changed" | "invalid" | "not_reviewable";

export type ReviewedAdjustment = {
  adjustmentId: string;
  split: RefundSplit;
  /** The split differs from the one proposed. */
  changed: boolean;
};

export type RefundReviewPlan =
  | { ok: false; kind: ReviewRefusalKind; message: string }
  | {
      ok: true;
      adjustments: ReviewedAdjustment[];
      /** The reason kept with the review; null when none was given. */
      note: string | null;
      /** Some split differs from the one proposed (a reason is then required). */
      changed: boolean;
      totals: RefundSplit;
      /** The artist parts reach what the artist would be paid: the payout is cancelled, not released. */
      cancelsPayout: boolean;
      /** The payout was already paid and the artist now owes money back above the recovery threshold. */
      owedBackPence: number;
      /** `refunded_pence` and net are rewritten (never on a paid payout). */
      rewritesNet: boolean;
    };

export function formatPounds(pence: number): string {
  return `£${(pence / 100).toFixed(2)}`;
}

/**
 * What can still come off the artist: the sale price less deductions and every artist part
 * already taken. A paid payout's `refundedPence` stays at the figure it was paid at, so the
 * artist parts reviewed since count too: the larger of the two is what is already taken.
 */
export function artistRoomPence(
  payout: Pick<
    ReviewablePayout,
    "grossPence" | "deductionsPence" | "refundedPence" | "reviewedArtistPence"
  >,
): number {
  const taken = Math.max(payout.refundedPence, payout.reviewedArtistPence);
  return Math.max(0, payout.grossPence - payout.deductionsPence - taken);
}

function refuse(kind: ReviewRefusalKind, message: string): RefundReviewPlan {
  return { ok: false, kind, message };
}

function sameSplit(a: RefundSplit, b: RefundSplit): boolean {
  return (
    a.artistPence === b.artistPence &&
    a.deliveryPence === b.deliveryPence &&
    a.goodwillPence === b.goodwillPence
  );
}

/**
 * Checks a review against the payout and the refunds waiting for it, and says what confirming it
 * does. Refuses when the figures the reviewer saw are no longer current, when a split does not
 * add up, when the artist would lose more than the sale price leaves, and when a split that
 * differs from the proposal comes without a reason.
 */
export function planRefundReview(
  payout: ReviewablePayout,
  open: readonly OpenAdjustment[],
  submitted: SubmittedReview,
): RefundReviewPlan {
  if (payout.version !== submitted.payoutVersion) {
    return refuse("figures_changed", REFUND_REVIEW_FIGURES_CHANGED_MESSAGE);
  }
  if (payout.status === "cancelled") {
    return refuse("not_reviewable", "This payout was cancelled, so there is nothing to review");
  }
  const sent = new Map(submitted.adjustments.map((row) => [row.adjustmentId, row]));
  if (
    open.length === 0 ||
    sent.size !== submitted.adjustments.length ||
    sent.size !== open.length ||
    open.some((row) => sent.get(row.adjustmentId)?.version !== row.version)
  ) {
    return refuse("figures_changed", REFUND_REVIEW_FIGURES_CHANGED_MESSAGE);
  }

  const reviewed: ReviewedAdjustment[] = [];
  const totals: RefundSplit = { artistPence: 0, deliveryPence: 0, goodwillPence: 0 };
  for (const row of open) {
    const split = sent.get(row.adjustmentId) as RefundSplit;
    if (split.artistPence + split.deliveryPence + split.goodwillPence !== row.sharePence) {
      return refuse("invalid", refundReviewSplitMessage(formatPounds(row.sharePence)));
    }
    totals.artistPence += split.artistPence;
    totals.deliveryPence += split.deliveryPence;
    totals.goodwillPence += split.goodwillPence;
    reviewed.push({
      adjustmentId: row.adjustmentId,
      split: {
        artistPence: split.artistPence,
        deliveryPence: split.deliveryPence,
        goodwillPence: split.goodwillPence,
      },
      changed: row.defaultSplit !== null && !sameSplit(split, row.defaultSplit),
    });
  }

  const roomPence = artistRoomPence(payout);
  if (totals.artistPence > roomPence) {
    return refuse("invalid", refundReviewItemPartMessage(formatPounds(roomPence)));
  }

  const changed = reviewed.some((row) => row.changed);
  const given = submitted.note?.trim() ? submitted.note.trim() : null;
  // A reason explains a change to the proposal, or a split chosen where none was proposed; with
  // neither there is nothing to explain, so none is kept.
  const note = changed || open.some((row) => row.defaultSplit === null) ? given : null;
  if (changed && note === null) {
    return refuse("invalid", REFUND_REVIEW_NOTE_REQUIRED_MESSAGE);
  }
  if (note !== null && note.length > REFUND_REVIEW_NOTE_MAX_LENGTH) {
    return refuse("invalid", "The reason is too long");
  }

  const paid = payout.status === "paid";
  const cancelsPayout = !paid && totals.artistPence > 0 && totals.artistPence >= roomPence;
  // A paid payout keeps the net it was paid at: what is owed back is every reviewed artist part
  // the net does not already reflect, and it is recovered by hand, above the threshold only.
  const owedPence = paid
    ? Math.max(0, payout.reviewedArtistPence + totals.artistPence - payout.refundedPence)
    : 0;
  return {
    ok: true,
    adjustments: reviewed,
    note,
    changed,
    totals,
    cancelsPayout,
    owedBackPence: owesBackAfterPayout(owedPence) ? owedPence : 0,
    rewritesNet: !paid,
  };
}

/**
 * The sentence on the order's timeline. Both amounts are always named, so a review that moves
 * nothing off the artist still reads "£0.00 off ...'s payout".
 */
export function describeRefundReview(input: {
  payeeName: string;
  artistPence: number;
  laxPence: number;
  note: string | null;
}): string {
  const base = `Refund reviewed: ${formatPounds(input.artistPence)} off ${input.payeeName}'s payout, ${formatPounds(input.laxPence)} paid by LAX`;
  return input.note ? `${base} with a change: ${input.note}` : base;
}
