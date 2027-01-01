/**
 * Money coming back from a Bid seller after the books recorded their payout as paid. The plan
 * defines no reversing document, so nothing is written to the books: a person is told, and settles
 * it there by hand. Before a payment is booked nothing changes.
 */
import type { DocumentRecord } from "../lifecycle.js";
import type { Pence } from "../money.js";
import { isPence } from "../money.js";
import { type Result, ok, refuse } from "../result.js";
import {
  EMPTY_PROJECTION,
  type PayoutReturnKind,
  type Projection,
  type ProjectionCode,
  type ProjectionPolicy,
} from "./projection.js";

/**
 * Where a bill payment stands: `booked` (the books hold it, or may), `in_flight` (queued or being
 * sent, so it will be booked or refused shortly), `not_booked` (none, cancelled, refused or parked).
 */
export type PaymentBooking = "booked" | "in_flight" | "not_booked";

export function paymentBooking(record: DocumentRecord | null): PaymentBooking {
  switch (record?.status) {
    case "issued":
      return "booked";
    case "pending":
    case "sending":
    case "unknown":
      return "in_flight";
    case "needs_review":
      // An owed lookup may find it in the books: a person is told rather than not.
      return record.lookup === "owed" || record.issued !== null ? "booked" : "not_booked";
    default:
      return "not_booked";
  }
}

/** One payout of the seller's and where its bill payment stands. */
export interface PayoutPaymentInBooks {
  readonly payoutId: string;
  /** The Stripe transfer the payout records, when one transfer paid it. */
  readonly stripeTransferId: string | null;
  readonly reference: string;
  readonly booking: PaymentBooking;
  /** What the payment paid; 0 when there is none. */
  readonly grossPence: Pence;
}

export interface PayoutReturnFacts {
  readonly kind: PayoutReturnKind;
  readonly sellerId: string;
  /** The Stripe transfer the money came back from, when the event names one. */
  readonly stripeTransferId: string | null;
  /** What came back; null when the whole payout did. */
  readonly amountPence: Pence | null;
  /**
   * The payments the money may have come from, newest first: the reversed payout's own, or every
   * paid payout of a seller who paid money back.
   */
  readonly payments: readonly PayoutPaymentInBooks[];
}

export const projectBidPayoutMoneyReturned: ProjectionPolicy<PayoutReturnFacts> = (
  facts,
): Result<Projection, ProjectionCode> => {
  const booked = facts.payments.find((p) => p.booking === "booked");
  if (!booked) {
    return facts.payments.some((p) => p.booking === "in_flight")
      ? refuse("payment_in_flight", "the payout's payment is still on its way to the books")
      : ok(EMPTY_PROJECTION);
  }
  const amountPence = facts.amountPence ?? booked.grossPence;
  if (!isPence(amountPence) || amountPence <= 0) {
    return refuse("bad_facts", "money that came back is a positive whole number of pence");
  }
  return ok({
    documents: [],
    returned: [
      {
        kind: facts.kind,
        payoutId: booked.payoutId,
        sellerId: facts.sellerId,
        stripeTransferId: facts.stripeTransferId ?? booked.stripeTransferId,
        amountPence,
        billPaymentReference: booked.reference,
      },
    ],
  });
};
