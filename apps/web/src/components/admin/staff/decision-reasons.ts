import type { ConfirmReason } from "@auction/staff-ui";

/**
 * The written reason each customer-facing staff decision asks for, in one place so the full
 * screens, the dashboard inbox and its bulk bar ask the same question with the same limits.
 */

/** The shortest rejection reason accepted; it is sent to the seller. */
export const SUBMISSION_REJECT_REASON_MIN = 10;

export const SUBMISSION_REJECT_REASON: ConfirmReason = {
  label: "Reason for the seller",
  description: "Sent to the seller as written.",
  minLength: SUBMISSION_REJECT_REASON_MIN,
  maxLength: 2000,
};

export const CONDITION_REPORT_DECLINE_REASON: ConfirmReason = {
  label: "Reason for declining",
  description: "Sent to the buyer as written and kept with the request.",
  maxLength: 2000,
};

export const REGISTRATION_REJECT_REASON: ConfirmReason = {
  label: "Reason",
  description: "Why this registration is not accepted.",
  maxLength: 500,
};
