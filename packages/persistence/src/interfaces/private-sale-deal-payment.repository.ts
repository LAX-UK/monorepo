import type {
  PayoutLine,
  PrivateSaleDealPayment,
  PrivateSalePaymentRail,
  PrivateSalePayoutDeal,
} from "@auction/types";

export type NewPrivateSaleDealPayment = {
  dealId: string;
  buyerLegalEntityId: string;
  createdByUserId: string | null;
  rail: PrivateSalePaymentRail;
  amountMinor: number;
};

/** A deal has one live payment. Asking for another returns the one that holds the deal. */
export type ClaimDealPaymentResult =
  | { kind: "created"; payment: PrivateSaleDealPayment }
  | { kind: "existing"; payment: PrivateSaleDealPayment };

export interface IPrivateSaleDealPaymentReader {
  findById(id: string): Promise<PrivateSaleDealPayment | null>;
  /** The payment that holds the deal: open, processing or paid. */
  findLiveForDeal(dealId: string): Promise<PrivateSaleDealPayment | null>;
  findByPaymentIntentId(paymentIntentId: string): Promise<PrivateSaleDealPayment | null>;
  findByChargeId(chargeId: string): Promise<PrivateSaleDealPayment | null>;
  /** Newest first. */
  listForDeal(dealId: string): Promise<PrivateSaleDealPayment[]>;
  /** Reads the payment and locks its row until the surrounding transaction ends. */
  findByIdForUpdate(id: string): Promise<PrivateSaleDealPayment | null>;
}

/** Each move is applied only from the statuses that may make it, and returns `null` otherwise. */
export interface IPrivateSaleDealPaymentWriter {
  claim(input: NewPrivateSaleDealPayment): Promise<ClaimDealPaymentResult>;
  recordCheckout(
    id: string,
    checkout: { sessionId: string; paymentIntentId: string | null },
  ): Promise<void>;
  markProcessing(id: string): Promise<PrivateSaleDealPayment | null>;
  markPaid(
    id: string,
    paid: { chargeId: string | null; paymentIntentId: string | null; at: Date },
  ): Promise<PrivateSaleDealPayment | null>;
  markCancelled(id: string): Promise<PrivateSaleDealPayment | null>;
  /**
   * Finance saw a bank transfer land: an open payment becomes paid with who recorded it and the
   * bank's reference. Returns `null` unless the payment was open.
   */
  markPaidByTransfer(
    id: string,
    transfer: { recordedByUserId: string; bankReference: string; at: Date },
  ): Promise<PrivateSaleDealPayment | null>;
  /**
   * Part of a paid payment went back. The payment stays paid; the total returned only ever goes
   * up, so a repeated or out-of-order report changes nothing. Returns `null` when it does not.
   */
  markPartlyRefunded(
    id: string,
    refund: { refundedMinor: number; at: Date },
  ): Promise<PrivateSaleDealPayment | null>;
  markRefunded(
    id: string,
    refund: { refundedMinor: number; refundId: string | null; at: Date },
  ): Promise<PrivateSaleDealPayment | null>;
  /**
   * A refund the payment provider reported failed or cancelled is taken back: the total returned
   * goes down to `refundedMinor`, and a payment closed as refunded is paid again. Returns `null`
   * when the total is not lower than the one recorded, so a repeated report changes nothing.
   */
  markRefundReversed(
    id: string,
    reversal: { refundedMinor: number },
  ): Promise<PrivateSaleDealPayment | null>;
}

/** What the invoice stage leaves on the deal, and what the buyer's other open deals add up to. */
export interface IPrivateSaleDealFinanceStore {
  recordInvoiceReference(dealId: string, reference: string): Promise<void>;
  /** The prices of the buyer's other deals that are agreed but not yet paid out, in pence. */
  sumOtherOpenExposureMinor(buyerLegalEntityId: string, excludeDealId: string): Promise<number>;
}

/** The seller's side of released deals: what the payout run reads and the line it writes. */
export interface IPrivateSaleDealPayoutStore {
  /**
   * Released deals of the seller whose buyer has paid and that no payout line settles yet.
   * `lockPayments` holds each deal's payment row until the transaction ends, so the run reads what
   * was refunded with no refund in flight; a preview reads without holding anything.
   */
  findUnsettledReleased(
    sellerLegalEntityId: string,
    options?: { lockPayments?: boolean },
  ): Promise<PrivateSalePayoutDeal[]>;
  listSellerLegalEntityIdsWithUnsettledReleased(): Promise<string[]>;
  /**
   * Adds the sale line that settles the deal to the payout, for the deal's price as a decimal
   * amount. Returns `null` when a line already settles the deal.
   */
  insertSaleLine(input: {
    payoutId: string;
    dealId: string;
    amount: string;
    /** The London days the payment is dated, its hold ends, and the seller is to be paid by. */
    paidOn?: string | null;
    clearedOn?: string | null;
    payBy?: string | null;
  }): Promise<PayoutLine | null>;
  /**
   * Adds the refund line that goes with the deal's sale line: what the seller is charged for the
   * part refunds the buyer had before the payout (a negative amount). A refund line cannot name
   * the deal, so the deal's reference is in its note.
   */
  insertRefundLine(input: {
    payoutId: string;
    dealId: string;
    amount: string;
    buyerRefundMinor: number;
    note: string;
  }): Promise<PayoutLine>;
  /** Whether a payout line already settles the deal, so its money can no longer be pulled back. */
  hasPayoutLine(dealId: string): Promise<boolean>;
  /** Released deals whose payout has been paid, so the deal can be settled. */
  listReleasedWithPaidPayout(limit: number): Promise<{ dealId: string; payoutId: string }[]>;
}
