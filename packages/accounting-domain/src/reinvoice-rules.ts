import { type Pence, isPence } from "./money.js";
import { type Result, ok, refuse } from "./result.js";

/**
 * When staff may raise a new invoice for a sale whose invoice a credit note cancelled (the owner's
 * rule 2 for buyer defaults, `docs/design/buyer-default-and-refunds.md`). Pure: callers load the
 * facts, ask, and act on the answer. The credit note is never undone: the new invoice is another
 * invoice, with its own reference, that follows the credited one.
 */

/** What the lot is doing now, read under the lot's lock by the caller. */
export type ReinvoiceLotStanding =
  /** Ended and without a buyer, with no offer open: the sale can be taken up again. */
  | "free"
  /** Back in inventory or in another sale: it is not the sale that was invoiced. */
  | "returned_to_inventory"
  /** An offer to the next bidder is being made or is open. */
  | "offer_open"
  /** Another buyer holds the lot, or another live invoice stands on it. */
  | "sold_again";

export interface ReinvoiceFacts {
  readonly invoice: {
    readonly id: string;
    /** The invoice was cancelled (a buyer default cancels it). */
    readonly cancelled: boolean;
    readonly totalPence: Pence;
  };
  /** What issued credit notes took off the invoice, in whole pence. */
  readonly creditedPence: Pence;
  /** The invoice that already follows this one, if any. */
  readonly followedByInvoiceId: string | null;
  readonly lot: ReinvoiceLotStanding;
}

export type ReinvoiceRefusalCode =
  | "bad_amount"
  | "not_cancelled"
  | "not_credited"
  | "partly_credited"
  | "already_followed"
  | "lot_returned_to_inventory"
  | "offer_open"
  | "sold_again";

/** The key one credited invoice raises its follow-up under, whoever asks and however often. */
export function reinvoiceKey(creditedInvoiceId: string): string {
  return `reinvoice:${creditedInvoiceId}`;
}

/**
 * Whether a new invoice may be raised after this invoice's credit note. Allowed only when the
 * invoice is cancelled and credited in full, no invoice follows it yet, and the sale is still free
 * to take up again. The first refusal found is the one returned, in the order staff would fix them.
 */
export function checkReinvoice(
  facts: ReinvoiceFacts,
): Result<{ key: string }, ReinvoiceRefusalCode> {
  const { invoice } = facts;
  if (!isPence(invoice.totalPence) || invoice.totalPence <= 0) {
    return refuse("bad_amount", "The invoice total is not a positive amount.");
  }
  if (!isPence(facts.creditedPence) || facts.creditedPence < 0) {
    return refuse("bad_amount", "The credited amount is not a whole number of pence.");
  }
  if (!invoice.cancelled) {
    return refuse("not_cancelled", "This invoice has not been cancelled, so it still stands.");
  }
  if (facts.followedByInvoiceId !== null) {
    return refuse("already_followed", "A new invoice has already been raised for this sale.");
  }
  if (facts.creditedPence === 0) {
    return refuse("not_credited", "The credit note for this invoice has not been issued yet.");
  }
  if (facts.creditedPence !== invoice.totalPence) {
    return refuse(
      "partly_credited",
      "The credit notes for this invoice do not cover all of it, so it still stands in part.",
    );
  }
  switch (facts.lot) {
    case "free":
      return ok({ key: reinvoiceKey(invoice.id) });
    case "returned_to_inventory":
      return refuse(
        "lot_returned_to_inventory",
        "The lot has gone back to inventory, so this sale cannot be taken up again.",
      );
    case "offer_open":
      return refuse(
        "offer_open",
        "An offer to the next bidder is open. Withdraw it before raising a new invoice.",
      );
    default:
      return refuse("sold_again", "The lot has been sold again, so this sale cannot be taken up.");
  }
}
