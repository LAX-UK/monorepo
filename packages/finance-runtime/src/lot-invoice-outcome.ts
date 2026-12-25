/**
 * Why `ensureForLot` raised no invoice. Every answer says whether the sale is settled, gone, or
 * needs a person: a caller switches on `lotInvoiceFollowUp` so a new reason cannot be dropped.
 */
export const LOT_INVOICE_NOT_RAISED_REASONS = [
  "lot_not_found",
  "lot_not_ended",
  "no_winner",
  "missing_buyer_legal_entity",
  "missing_seller_legal_entity",
  "payment_already_exists",
  "already_refunded",
  "invalid_payment_amount",
  "hammer_above_bid_ceiling",
  "lot_moved",
] as const;

export type LotInvoiceNotRaisedReason = (typeof LOT_INVOICE_NOT_RAISED_REASONS)[number];

/**
 * - `none`: an invoice already stands (or was refunded), or there is no award to invoice.
 * - `staff`: an invoice is owed but the data is wrong, or the amount is one we will not invoice
 *   unseen (a hammer above the lot's bid ceiling); a person must look.
 */
export type LotInvoiceFollowUp = "none" | "staff";

export function lotInvoiceFollowUp(reason: LotInvoiceNotRaisedReason): LotInvoiceFollowUp {
  switch (reason) {
    case "lot_not_found":
    case "lot_not_ended":
    case "no_winner":
    case "payment_already_exists":
    case "already_refunded":
    case "lot_moved":
      return "none";
    case "missing_buyer_legal_entity":
    case "missing_seller_legal_entity":
    case "invalid_payment_amount":
    case "hammer_above_bid_ceiling":
      return "staff";
    default: {
      const unreachable: never = reason;
      return unreachable;
    }
  }
}
