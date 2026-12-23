import type { DirectBankRefundCode } from "./buyer-default-rules.js";

/**
 * Refusals only the stored rows can give, beside the domain's own (`DirectBankRefundCode`): the
 * credit note or payment is missing, the payment has no known sending account, the credit note
 * already has a bank refund, and the steps a refund goes through in order.
 */
export type DirectBankRefundStoredRefusalCode =
  | "credit_note_missing"
  | "credit_note_not_issued"
  | "credit_note_not_cancelling"
  | "payment_missing"
  | "payment_not_for_credit_note"
  | "source_account_missing"
  | "refund_exists_for_credit_note"
  | "refund_not_found"
  | "refund_not_approved"
  | "already_recorded"
  | "already_withdrawn"
  | "different_account_on_record"
  | "idempotency_key_in_use"
  /** The payment was not made by bank transfer (a card payment goes back to the card). */
  | "payment_not_bank_transfer"
  /** No money has been received on the payment, or it was already refunded in full. */
  | "payment_not_received"
  /** Stripe already refunded the payment. */
  | "payment_already_refunded"
  /** The person who recorded the sending account cannot approve a refund to it. */
  | "approver_recorded_source"
  /** The sending account cannot be corrected while a refund request is live for the payment. */
  | "source_has_active_refund"
  /** A correction that names the account already on record. */
  | "source_unchanged"
  | "source_sealing_unavailable"
  | "bad_withdrawal"
  /** An approved refund may already be paid, so only a request nobody has approved is withdrawn. */
  | "approved_cannot_withdraw";

export type DirectBankRefundRefusalCode = DirectBankRefundCode | DirectBankRefundStoredRefusalCode;

/**
 * The words for each refusal: the one place they are written. The service, the routes and the
 * screens take their sentences from here, never from the domain's internal reasons.
 */
export const DIRECT_BANK_REFUND_COPY: Readonly<Record<DirectBankRefundRefusalCode, string>> = {
  bad_amount: "Enter the refund as whole pence, more than nothing.",
  bad_reason: "Give a reason of 10 to 1,000 characters.",
  bad_actor: "This action needs a signed-in staff member.",
  not_direct_bank:
    "This payment was made through Stripe, so it is refunded through Stripe, not by bank.",
  bad_account: "The sending account on record is not a valid UK account.",
  destination_not_source:
    "A bank refund goes only to the account the money came from. It cannot be sent anywhere else.",
  source_account_unknown:
    "The account this money came from is not known, so it cannot be refunded here. Find the source account first.",
  exceeds_refundable:
    "This is more than is left to give back. The credit note and the money actually received on the payment both limit it.",
  approver_is_requester:
    "You asked for this refund, so a different member of staff must approve it.",
  already_approved: "Someone else has already approved this refund.",
  not_approved: "A second member of staff must approve the refund before it is recorded.",
  bad_date: "Enter the day it was paid as a real date that is not in the future.",
  credit_note_missing: "That credit note could not be found.",
  credit_note_not_issued: "The credit note has not been issued yet. Try again once it has.",
  credit_note_not_cancelling:
    "Only the credit note that cancelled a buyer's invoice can be refunded by bank.",
  payment_missing: "That payment could not be found.",
  payment_not_for_credit_note: "That payment does not belong to this credit note's invoice.",
  source_account_missing:
    "No sending account is on record for this payment, so it cannot be refunded by bank.",
  refund_exists_for_credit_note: "This credit note already has a bank refund.",
  refund_not_found: "That bank refund could not be found.",
  refund_not_approved: "A second member of staff must approve the refund before it is recorded.",
  already_recorded: "This refund has already been recorded.",
  already_withdrawn: "This refund request was withdrawn.",
  payment_not_bank_transfer:
    "Only a payment made by bank transfer can be refunded this way. A card payment goes back to the card.",
  payment_not_received:
    "No money has been received on this payment, or what was received has already been given back.",
  payment_already_refunded: "This payment has already been refunded through Stripe.",
  approver_recorded_source:
    "You recorded the account this refund goes to, so a different member of staff must approve it.",
  source_has_active_refund:
    "A bank refund is waiting on this payment. Withdraw it before correcting the sending account.",
  source_unchanged: "That is the sending account already on record.",
  source_sealing_unavailable:
    "Bank accounts cannot be stored or read right now because the encryption key is not set up. Nothing was changed.",
  approved_cannot_withdraw:
    "This refund has been approved, so the money may already have left the bank. It can no longer be withdrawn.",
  bad_withdrawal: "Give a reason of 10 to 1,000 characters for withdrawing the request.",
  different_account_on_record:
    "This payment already has a different sending account on record. To change it, correct it with a reason; the earlier record stays in the history.",
  idempotency_key_in_use:
    "That request key was already used for another refund. Open the form again to ask afresh.",
};

export function directBankRefundMessage(code: DirectBankRefundRefusalCode): string {
  return DIRECT_BANK_REFUND_COPY[code];
}

/** The refusal for a Stripe bank-transfer refund whose sending account Stripe did not report. */
export const STRIPE_SOURCE_ACCOUNT_UNKNOWN_COPY =
  "Stripe did not report the account this bank transfer came from, so it cannot be refunded through Stripe. Refund it by bank to the source account, with a second member of staff approving.";
