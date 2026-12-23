import { ADMIN_REFUND_BUYER_REASON_MIN } from "@auction/validators";

/**
 * What staff are told before they release or refund a payment held for manual review. The payments
 * page and the work inbox both confirm with these words, so the same action reads the same
 * wherever it starts.
 */
export const MANUAL_REVIEW_RELEASE = {
  confirmLabel: "Release for checkout",
  title: (amount: string) => `Release ${amount} for checkout?`,
  description:
    "If the buyer has already paid, the payment is taken now. Otherwise the winner can check out again, usually by UK bank transfer for high-value lots.",
} as const;

export const MANUAL_REVIEW_REFUND = {
  title: (amount: string, winner: string) => `Refund ${amount} to ${winner}?`,
  confirmLabel: (amount: string) => `Refund ${amount}`,
  description:
    "The winning payment is refunded and the lot does not settle. A refund cannot be undone.",
  reason: {
    label: "Reason for the refund",
    description: "Kept in the audit log with your name.",
    minLength: ADMIN_REFUND_BUYER_REASON_MIN,
  },
} as const;

/** Why refund is not offered for a hold no money was taken for. */
export const NOTHING_TO_REFUND =
  "There is nothing to refund: no payment was taken, or it is already refunded";

/** Why release is not offered for a total no online payment takes. */
export const OVER_ONLINE_LIMIT_RELEASE_BLOCKED =
  "Above the online limit: record the bank transfer when it arrives";

/** Why a transfer cannot be recorded for a compliance hold. */
export const COMPLIANCE_RECORD_BLOCKED = "Recorded once the MLRO clears the compliance case";

/** Why release is not offered for a compliance hold. */
export const COMPLIANCE_RELEASE_BLOCKED = "Released once the MLRO clears the compliance case";
