import type { AdminPayoutList } from "@auction/shop-contracts";
import {
  PAYOUT_PAID_REFERENCE_MAX_LENGTH,
  REFUND_RECOVER_ABOVE_PENCE,
} from "@auction/shop-contracts";
import { formatStaffMoney, humanizeStatus } from "@auction/staff-ui";
import { presentStatus } from "./staff-status";

/*
 * How a payout reads in the list and its panel, and when it may be marked paid. Pure, so the rules
 * are tested without rendering. The API pays out only `due` payouts, so the screen offers the
 * action for those alone and explains the one state that will become payable.
 */

export type PayoutRow = AdminPayoutList["items"][number];

export const presentPayoutStatus = presentStatus("payout");

const PAYOUT_SOURCE_LABELS: Record<string, string> = {
  order_line: "Shop order",
  third_party_sale: "Third-party sale",
  original_sale: "Original sale",
};

export function payoutSourceLabel(source: string): string {
  return PAYOUT_SOURCE_LABELS[source] ?? humanizeStatus(source);
}

/** What staff quote and paste for a payout: the first eight characters of its id. */
export function payoutReference(payoutId: string): string {
  return payoutId.slice(0, 8);
}

/** The holds, as the API words them, in the order the first one is named when Mark paid waits. */
const HOLD_WAIT_REASONS: Readonly<Record<string, string>> = {
  "Waiting for delivery": "On hold until delivery is recorded",
  "Refund in progress": "On hold until the refund goes through",
  "Refund failed": "On hold until the failed refund is retried or replaced",
  "Refund review": "On hold until the refund is reviewed",
  Dispute: "On hold until the dispute is won or withdrawn",
  "Dispute review": "On hold until the dispute is reviewed",
  Cancellation: "On hold for the cancellation",
  "Owed back": "On hold: the artist owes money back",
  "Print swapped": "On hold: the print was swapped",
};

/** The On hold column: every reason the payout is held, comma separated; null when none. */
export function holdsText(payout: Pick<PayoutRow, "holds">): string | null {
  const holds = payout.holds ?? [];
  return holds.length > 0 ? holds.join(", ") : null;
}

/** The first hold, in the sentence the disabled Mark paid gives; null when nothing holds the payout. */
export function firstHoldReason(payout: Pick<PayoutRow, "holds">): string | null {
  const first = payout.holds?.[0];
  if (!first) return null;
  return HOLD_WAIT_REASONS[first] ?? `On hold: ${first.toLowerCase()}`;
}

/** Refunds on this payout waiting for finance, from the count or, from an older API, the hold. */
export function refundsToReviewCount(payout: Pick<PayoutRow, "refundsToReview" | "holds">): number {
  if (payout.refundsToReview !== undefined) return payout.refundsToReview;
  return payout.holds?.includes("Refund review") ? 1 : 0;
}

/** "Review refund…" is offered to people who may review, on a payout with a refund to review. */
export function canReviewRefund(
  payout: Pick<PayoutRow, "refundsToReview" | "holds">,
  options: { canMarkPaid: boolean },
): boolean {
  return options.canMarkPaid && refundsToReviewCount(payout) > 0;
}

export type MarkPaidAvailability =
  | { kind: "hidden" }
  | { kind: "available" }
  | { kind: "blocked"; reason: string };

/**
 * Whether "Mark paid" is offered. Roles that cannot pay never see it. For the rest, a due payout
 * with nothing holding it can be paid; one that is held, or still in its refund period, is shown
 * disabled with the first reason; paid or cancelled payouts have no payment action at all.
 */
export function markPaidAvailability(
  payout: Pick<PayoutRow, "status" | "holds">,
  options: { canMarkPaid: boolean },
): MarkPaidAvailability {
  if (!options.canMarkPaid) return { kind: "hidden" };
  // A hold is the first thing in the way, whatever the status: the reason names it.
  const held = firstHoldReason(payout);
  switch (payout.status) {
    case "due":
      return held ? { kind: "blocked", reason: held } : { kind: "available" };
    case "pending_refund_period":
      return {
        kind: "blocked",
        reason: held ?? "Payable once the refund period ends",
      };
    default:
      return { kind: "hidden" };
  }
}

/** The words on the confirm button, repeating the amount being paid out. */
export function markPaidConfirmLabel(payout: Pick<PayoutRow, "netPence">): string {
  return `Mark ${formatStaffMoney(payout.netPence)} paid`;
}

export function markPaidTitle(payout: Pick<PayoutRow, "ownerDisplayName">): string {
  return `Mark the payout to ${payout.ownerDisplayName} as paid?`;
}

export const PAYOUT_PAID_REFERENCE_LIMIT = PAYOUT_PAID_REFERENCE_MAX_LENGTH;

/**
 * What the panel shows for the money: the sale, the fees, what is refunded and the net. An unpaid
 * payout with a refund to review shows the net the rules propose, marked provisional. A paid
 * payout's net is never rewritten (a review records what the artist owes back instead), so it
 * keeps the net it was paid at and says what the review would ask back.
 */
export function panelFigures(
  payout: Pick<PayoutRow, "grossPence" | "deductionsPence" | "refundedPence" | "netPence"> & {
    status?: string;
  },
  /** The artist parts the rules propose for refunds still to review; 0 when none, or not loaded. */
  proposedArtistPence: number,
  toReview: boolean,
): {
  refundedPence: number;
  /** What the artist is paid; for a paid payout, what was paid. */
  netPence: number;
  /** The net is not final: a refund is still to review (never for a payout already paid). */
  provisional: boolean;
  showRefunded: boolean;
  /** The payout was paid: its net stays as paid. */
  paid: boolean;
  /** What the artist would owe back if the proposed split stands; only on a paid payout. */
  owedBackPence: number;
} {
  const paid = payout.status === "paid";
  const taken = payout.refundedPence ?? 0;
  const refundedPence = taken + (toReview ? proposedArtistPence : 0);
  const netPence =
    toReview && !paid
      ? Math.max(0, payout.grossPence - payout.deductionsPence - refundedPence)
      : payout.netPence;
  const owed = paid && toReview ? proposedArtistPence : 0;
  return {
    refundedPence,
    netPence,
    provisional: toReview && !paid,
    showRefunded: refundedPence > 0 || toReview,
    paid,
    owedBackPence: owed > REFUND_RECOVER_ABOVE_PENCE ? owed : 0,
  };
}
