import type { ReinvoiceRefusalCode } from "./reinvoice-rules.js";

/**
 * Refusals only the stored rows can give, beside the domain's own: the invoice is not the lot's
 * latest default invoice, the payment it was paid with is not cancelled, the seller terms it was
 * sold on are missing, and the cases of money that reached the cancelled payment late that the
 * design does not let be applied to a new invoice. Persistence returns these codes and nothing
 * else; the staff-facing sentence for each is `reinvoiceRefusalMessage`, written once, here.
 */
export type ReinvoiceStoredRefusalCode =
  | "not_latest_default"
  | "payment_not_cancelled"
  | "terms_missing"
  | "hammer_missing"
  | "lines_missing"
  | "payment_record_missing"
  | "late_money_unreadable"
  | "late_money_no_charge"
  | "late_money_not_supported_here"
  | "late_money_more_than_one"
  | "late_money_in_group"
  | "late_money_overpaid"
  | "late_money_part_paid"
  | "late_money_already_recorded"
  | "late_money_booked"
  /** The whole amount of the money was refunded. */
  | "late_money_refunded"
  /** A refund of the money is still pending: it may yet go through, or fail. */
  | "late_money_refund_pending"
  /** Part of the money was refunded, and the rest can still be refunded by finance. */
  | "late_money_part_refunded"
  /** The payment was refunded, but money for it is still open (another payment, or a refund not final). */
  | "late_money_refund_open"
  /** An AML hold or sanctions block on the payer. */
  | "late_money_held"
  /** A closed, under-review or unverified account, which cannot take payments. */
  | "late_money_account_blocked";

export type ReinvoiceRepositoryRefusalCode = ReinvoiceRefusalCode | ReinvoiceStoredRefusalCode;

/** Why the payer's money must not be captured: a hold (AML, sanctions) or an account that cannot pay. */
export type LateMoneyBlock = "hold" | "account";

/** The refusal code for a block on the payer's money. */
export function lateMoneyBlockCode(
  block: LateMoneyBlock,
): "late_money_held" | "late_money_account_blocked" {
  return block === "hold" ? "late_money_held" : "late_money_account_blocked";
}

/** The words for each stored refusal: the one place they are written. */
export const REINVOICE_STORED_REFUSAL_COPY: Readonly<Record<ReinvoiceStoredRefusalCode, string>> = {
  not_latest_default:
    "This is not the invoice the lot's latest buyer default cancelled, so it cannot be re-invoiced.",
  payment_not_cancelled:
    "The payment for this invoice is not cancelled, so a new invoice cannot follow it.",
  terms_missing:
    "The seller terms this sale was made on are missing, so a new invoice cannot be raised.",
  hammer_missing:
    "This invoice has no hammer line, so the price of the sale cannot be taken up again.",
  lines_missing: "This invoice has no lines to copy.",
  payment_record_missing: "This invoice has no payment record to follow.",
  late_money_unreadable:
    "The money that arrived is not recorded clearly enough to apply to a new invoice. Handle it from the payments page.",
  late_money_no_charge:
    "The money that arrived has no charge recorded yet, so it cannot be applied to a new invoice. Handle it from the payments page.",
  late_money_not_supported_here:
    "Money has arrived for the cancelled invoice, and this environment cannot apply it to a new invoice.",
  late_money_more_than_one:
    "More than one payment arrived for the cancelled invoice. Refund the extra ones from the payments page first.",
  late_money_in_group:
    "The money arrived in a Pay several payment, which is settled from the payments page, not here.",
  late_money_overpaid:
    "The money that arrived is more than the invoice. Refund it from the payments page; it is not applied to a new invoice.",
  late_money_part_paid:
    "Only part of the invoice arrived. Part payments are not applied to a new invoice yet: refund it from the payments page, or wait until the buyer has paid the rest.",
  late_money_already_recorded:
    "That payment is already recorded against the cancelled invoice. Handle it from the payments page.",
  late_money_booked:
    "The books already hold a payment against the cancelled invoice. Handle it from the Accounting page first.",
  late_money_refunded: "This money was refunded. Re-invoice once the refund shows as complete.",
  late_money_refund_pending:
    "A refund of this money is still pending. Wait until the refund has gone through.",
  late_money_part_refunded:
    "Some of this money was refunded. Refund the rest from the payments page, then re-invoice.",
  late_money_refund_open:
    "The payment was refunded, but money for it is still open. Wait until the refund has gone through, then refund any other payment from the payments page.",
  late_money_held: "This money is on hold. Clear the hold before re-invoicing.",
  late_money_account_blocked:
    "This buyer's account cannot take payments. Refund the money from the payments page.",
};

/**
 * The sentence staff read for a refusal. A refusal of the domain's own (`checkReinvoice`) carries
 * its words as `detail`. `late_money_unreadable` with a detail says what the rule found.
 */
export function reinvoiceRefusalMessage(
  code: ReinvoiceRepositoryRefusalCode,
  detail?: string | null,
): string {
  if (code === "late_money_unreadable" && detail) {
    return `The money that arrived cannot be applied to a new invoice: ${detail}.`;
  }
  const stored = (REINVOICE_STORED_REFUSAL_COPY as Readonly<Record<string, string>>)[code];
  return stored ?? detail ?? "A new invoice cannot be raised for this sale.";
}
