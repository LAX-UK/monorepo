/** Payout Status */
export const payoutStatuses = [
  "scheduled",
  /** Staff pressed pay: Stripe transfers, one per sale line, are being created. */
  "sending",
  "in_transit",
  "paid",
  "failed",
  "reversed",
  "clawback_pending",
  /** Stripe already holds a transfer for this payout that we cannot safely adopt: staff must look. */
  "transfer_blocked",
] as const;
export type PayoutStatus = (typeof payoutStatuses)[number];

/** Whether a value read from outside (a URL, an API body) is one of the payout statuses. */
export function isPayoutStatus(value: unknown): value is PayoutStatus {
  return typeof value === "string" && (payoutStatuses as readonly string[]).includes(value);
}

/** Payout Line Kind */
export const payoutLineKinds = [
  "sale",
  "refund",
  "dispute",
  "chargeback",
  "platform_credit",
  "adjustment",
  "reversal",
  /** Money brought back from a seller who owed it: a Stripe reversal, or money they paid. */
  "recovery",
] as const;
export type PayoutLineKind = (typeof payoutLineKinds)[number];

/** Legal Entity Payout Method (Stripe Connect metadata) */
export type LegalEntityPayoutMethod = {
  id: string;
  legalEntityId: string;
  provider: string;
  stripeExternalAccountId: string | null;
  isDefault: boolean;
  status: "active" | "retired";
  createdAt: Date;
  retiredAt: Date | null;
};

/** Payout - settlement run for a legal entity */
export type Payout = {
  id: string;
  legalEntityId: string;
  periodStart: Date;
  periodEnd: Date;
  grossAmount: string;
  platformFee: string;
  stripeFee: string;
  netAmount: string;
  currency: string;
  status: PayoutStatus;
  stripeTransferId: string | null;
  xeroBillId: string | null;
  failureReason: string | null;
  processedAt: Date | null;
  /** cached payout statement PDF URL (Spaces or local). */
  statementUrl: string | null;
  /** populated when PDF generation fails after max retries. */
  statementGenerationError: string | null;
  createdAt: Date;
  /**
   * When a transfer on a `sending` payout had been unknown for a day and the reconcile marked the
   * payout for staff; `null` when nothing is flagged. Only ever set while the status is `sending`.
   * It is not a stalled send: it means a transfer may exist at Stripe that nobody has confirmed.
   */
  sendNeedsAttentionAt?: Date | null;
  /**
   * List reads only: a non-legacy line transfer of the payout is pending or of unknown outcome, so
   * a retry must wait for Stripe's answer.
   */
  sendWaitingOnStripe?: boolean;
  /**
   * List reads only: the payout is `sending` and its send is not moving (nothing has touched it for
   * 15 minutes; a requeue by the sweep counts as activity), so staff may start it again.
   */
  sendStalled?: boolean;
  /**
   * List reads only: the pence of the payout's net that no live Stripe transfer covers, which is
   * what a retry would send (the retry works it out again under the payout's lock).
   */
  sendUnsentMinor?: number;
  /** The seller's display name; filled by list reads, so a list never looks it up per row. */
  legalEntityName?: string | null;
  /**
   * The hammer, commission and VAT on commission of the lot sales on the payout, from their
   * seller-terms snapshots. `null` on payouts made before payouts were paid from the snapshot.
   */
  sellerTermsTotals?: PayoutSellerTermsTotals | null;
};

/** A payout's lot sales split the way the seller-terms snapshot splits each one. */
export type PayoutSellerTermsTotals = {
  hammer: string;
  commission: string;
  commissionVat: string;
};

/** Payout Line - individual line item in a payout */
export type PayoutLine = {
  id: string;
  payoutId: string;
  paymentId: string | null;
  /** The private sale deal a sale line settles, in place of a lot payment. */
  privateSaleDealId?: string | null;
  amount: string;
  kind: PayoutLineKind;
  createdByUserId: string | null;
  note: string | null;
  createdAt: Date;
  /** The seller-terms snapshot a lot's sale line pays; `null` on lines paid under the old rule. */
  sellerTermsId?: string | null;
  /**
   * On a refund line: the buyer's refund, in pence, the line answers for; negative on a line giving
   * back a failed refund (the buyer refund it reverses).
   */
  buyerRefundPence?: number | null;
  /**
   * What a sale line's split is worked from, read with the line. For a line paid from a seller-terms
   * snapshot: the hammer, and the commission plus the VAT on it. For a line paid under the old rule:
   * the buyer's payment and LAX's fee on it.
   */
  payment?: { amount: string; platformFee: string } | null;
};

/** Admin Create Adjustment Input */
export type CreatePayoutAdjustmentInput = {
  amount: string;
  note: string;
};

/** Admin Reverse Payout Input */
export type ReversePayoutInput = {
  reason: string;
};

/**
 * A sale's seller figures as its seller-terms snapshot recorded them, in whole pence: the
 * hammer, the signed agreement's commission on it and the VAT on that commission, and what the
 * seller receives. Screens show these as they are; nothing re-works them.
 */
export type SellerTermsFigures = {
  hammerPence: number;
  commissionBps: number;
  commissionPence: number;
  /** `not_registered`: the Bid company is not VAT-registered, so no VAT is charged. */
  vatTreatment: "standard" | "not_registered";
  vatBps: number;
  vatPence: number;
  netPence: number;
};

/**
 * Who a Shop payout is recorded as paid by when a Stripe Connect transfer paid it (from the Shop's
 * Stripe balance), as opposed to staff marking it paid. The books read it to know the payout left
 * Stripe clearing; one constant so the Shop and the books can never disagree on it.
 */
export const SHOP_CONNECT_TRANSFER_ACTOR = "system:stripe-connect";
