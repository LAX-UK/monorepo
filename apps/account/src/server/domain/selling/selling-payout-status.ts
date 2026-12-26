import { formatDate } from "@/lib/format-date";
import type { PortalPayout } from "@auction/shop-contracts";
import type { StatusBadgeShape } from "@auction/ui/lax/status-badge";

export type PayoutStatusVm = {
  /** "Paid Fri 18 Sep 2026", "Due Fri 2 Oct 2026", "Waiting for refund period to end". */
  label: string;
  tone: "success" | "info" | "warning" | "neutral";
  /** The cue where the tone's default would say the wrong thing (a cancelled payout is over). */
  shape?: StatusBadgeShape;
  /** Whether the money has reached the seller, is still to come, or will not be paid. */
  stage: "paid" | "to_come" | "cancelled";
};

/** What a seller reads while a refund on the sale is being checked; the figures stay as they were. */
export const REFUND_HOLD_LABEL = "On hold: a refund is being checked";

/**
 * A payout's state in plain words, dated when the date means something. Before the refund
 * period ends Shop holds a placeholder due date, so none is shown.
 */
export function describePayoutStatus(
  status: string,
  dates: Pick<PortalPayout, "payoutDueAt" | "paidAt" | "refundUnderReview"> | null,
  /** Money went back to the buyer for this sale, so a cancelled payout says why. */
  refundedToBuyer = false,
): PayoutStatusVm {
  // A refund being checked holds the payout, whatever else is true of it. A paid or cancelled
  // payout has nothing left to hold, so it keeps its own words.
  if (dates?.refundUnderReview && status !== "paid" && status !== "cancelled") {
    return { label: REFUND_HOLD_LABEL, tone: "warning", stage: "to_come" };
  }
  switch (status) {
    case "paid":
      return {
        label: dates?.paidAt ? `Paid ${formatDate(dates.paidAt)}` : "Paid",
        tone: "success",
        stage: "paid",
      };
    case "due":
      return {
        label: dates?.payoutDueAt ? `Due ${formatDate(dates.payoutDueAt)}` : "Due",
        tone: "info",
        stage: "to_come",
      };
    case "pending_refund_period":
      return { label: "Waiting for refund period to end", tone: "warning", stage: "to_come" };
    case "cancelled":
      return {
        label: refundedToBuyer ? "Cancelled: refunded to the buyer" : "Cancelled",
        tone: "neutral",
        shape: "check",
        stage: "cancelled",
      };
    default:
      return { label: "Status not known", tone: "warning", stage: "to_come" };
  }
}
