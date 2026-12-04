import { ADMIN_REFUND_BUYER_REASON_MIN } from "@auction/validators";

/**
 * What staff are told before they release or refund a payment held for manual review. The payments
 * page and the work inbox both confirm with these words, so the same action reads the same
 * wherever it starts.
 */
export const MANUAL_REVIEW_RELEASE = {
  confirmLabel: "Release for checkout",
  description:
    "The winner can check out again, usually by UK bank transfer for high-value lots. No money is taken until Stripe confirms the payment.",
} as const;

export const MANUAL_REVIEW_REFUND = {
  description:
    "The winning payment is refunded and the lot does not settle. A refund cannot be undone.",
  reason: {
    label: "Reason for the refund",
    description: "Kept in the audit log with your name.",
    minLength: ADMIN_REFUND_BUYER_REASON_MIN,
  },
} as const;
