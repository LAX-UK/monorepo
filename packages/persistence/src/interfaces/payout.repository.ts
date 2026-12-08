import type { SellerClawbackFacts } from "@auction/domain";
import type {
  Payout,
  PayoutLine,
  PayoutLineKind,
  PayoutSellerTermsTotals,
  PayoutStatus,
} from "@auction/types";
import type { StoredSellerTerms } from "./sale-seller-terms.store.js";

/** A captured lot payment that is on no payout yet, with what settlement pays it from. */
export type PendingPaymentRow = {
  id: string;
  /** What the buyer paid. */
  amount: string;
  /** The old-rule fee stored on the payment; kept for audit, never paid from. */
  platformFee: string;
  capturedAt: Date | null;
  /** The lot the payment is for. */
  lotId: string | null;
  /** The payment's seller-terms snapshot, or `null` when it was raised before snapshots. */
  sellerTerms: StoredSellerTerms | null;
  /** What the buyer has been refunded for the payment so far, in pence. */
  refundedPence: number;
  /** How the buyer paid: through Stripe, or by a bank transfer staff recorded as received. */
  method: "stripe" | "recorded_bank_transfer";
  /** The instant the payment was captured (a card payment's hold counts from its London day). */
  paidAt: Date | null;
  /** The London day a recorded transfer was received (`YYYY-MM-DD`); null for a card payment. */
  receivedOn: string | null;
  /** A dispute on the payment is still open (or was lost): its sale does not join a payout. */
  disputeOpen: boolean;
};

/**
 * Where a seller's scheduled payouts stand, read with their rows locked: none, one that takes lines,
 * one that is frozen, or several left from before one open payout per seller (combined by the
 * reviewed backfill, never by a run).
 */
export type OpenPayoutPositionRow =
  | { state: "none" }
  | { state: "open"; payout: Payout }
  | { state: "frozen"; payout: Payout }
  | {
      state: "needs_combining";
      payouts: Payout[];
      /** The ids among them that take lines (none frozen), in the same order. */
      takingLines: string[];
    };

/** Where a line is: on a payout, or held for a seller's next one. */
export type PayoutLineLocationRow = {
  id: string;
  kind: PayoutLineKind;
  paymentId: string | null;
  /** The payout the line is on; null while it is held. */
  payoutId: string | null;
  /** Whose next payout the line is held for; null while it is on a payout. */
  heldLegalEntityId: string | null;
  heldCause: "dispute" | "refund" | "staff" | "recovery" | null;
  /** The seller the line belongs to: its payout's, or the one it is held for. */
  legalEntityId: string;
};

/** A payout's state as the freeze rule reads it, with its row locked. */
export type PayoutFreezeRow = {
  payoutId: string;
  legalEntityId: string;
  status: PayoutStatus;
  failureReason: string | null;
  /** An approval to pay it outside Stripe is in force. */
  outsideStripeApproved: boolean;
  netAmount: string;
};

/** One money movement towards a payout, as the double-pay guard reads it. */
export type PayoutDisbursementRow = {
  id: string;
  method: "stripe" | "outside_stripe";
  lineId: string | null;
  status: "pending" | "created" | "failed" | "outcome_unknown";
  amountMinor: number;
};

/** Whether a payment's dispute or buyer refund is still open. */
export type PaymentOpenFacts = {
  /** A dispute is open: not yet won, lost, closed or prevented. */
  disputeOpen: boolean;
  /** A dispute ended in a loss. */
  disputeLost: boolean;
  /** A buyer refund Stripe has not finished is being watched. */
  refundOpen: boolean;
};

/** A line put on the seller's record instead of a payout, to join the next payout that opens. */
export type HoldLineInput = {
  legalEntityId: string;
  paymentId: string | null;
  amount: string;
  kind: PayoutLineKind;
  note: string | null;
  sourceEventId?: string | null;
  buyerRefundPence?: number | null;
  cause: "dispute" | "refund" | "staff" | "recovery";
  reason: string;
};

export type CreatePayoutInput = {
  legalEntityId: string;
  periodStart: Date;
  periodEnd: Date;
  grossAmount: string;
  platformFee: string;
  stripeFee: string;
  netAmount: string;
  currency: string;
  /** The hammer, commission and VAT of the lot sales the payout pays from their snapshots. */
  sellerTermsTotals?: PayoutSellerTermsTotals | null;
};

export type InsertPayoutLineInput = {
  payoutId: string;
  paymentId: string | null;
  amount: string;
  kind: PayoutLineKind;
  createdByUserId: string | null;
  note: string | null;
  /** Stripe event ID for webhook-originated lines (idempotency). */
  sourceEventId?: string | null;
  /** On a lot's sale line: the seller-terms snapshot it pays. */
  sellerTermsId?: string | null;
  /** On a sale line: the London day the buyer's payment is dated, the day its hold ends and the day the seller is to be paid by. */
  paidOn?: string | null;
  clearedOn?: string | null;
  payBy?: string | null;
  /** On a private-sale deal's sale line: the deal it settles. */
  privateSaleDealId?: string | null;
  /**
   * On a refund line: the buyer's refund, in pence, the line answers for. Negative on a line giving
   * back a failed refund: the buyer refund it reverses (its amount is then zero or more).
   */
  buyerRefundPence?: number | null;
};

/** What a buyer's refund is charged back to the seller from: see `SellerClawbackFacts`. */
export type { SellerClawbackFacts };

export type ListPayoutsFilter = {
  legalEntityId?: string;
  status?: Payout["status"];
  /** A payout reference (PO-YYYY-XXXXXXXX), the start of a payout id, or a seller name. */
  search?: string;
  /** Only payouts still `sending` that the reconcile flagged: a transfer unknown for a day. */
  needsAttention?: boolean;
  limit?: number;
  offset?: number;
};

export type ReconcileStripeTransferPatch = {
  /** Stripe transfer id (tr_...). Persisted for idempotent lookup. */
  stripeTransferId: string;
  /** Next payout status derived from the Connect transfer lifecycle. */
  status: Payout["status"];
  /** Stripe fee in major currency units when available from webhook payload. */
  stripeFee?: string | undefined;
  /** Set when Stripe confirms the transfer was paid. */
  processedAt?: Date | null | undefined;
  failureReason?: string | null | undefined;
};

export interface IPayoutReadRepository {
  /** List payouts (admin or per-entity), newest first. */
  list(filter: ListPayoutsFilter): Promise<Payout[]>;
  /** Find a payout by id (any entity). */
  findById(payoutId: string): Promise<Payout | null>;

  /** Find a payout and lock its row until the surrounding transaction ends (SELECT FOR UPDATE). */
  findByIdForUpdate(payoutId: string): Promise<Payout | null>;

  /**
   * True while any sale line on the payout is for a payment, or a private-sale deal, whose dispute
   * still waits for staff to allocate it. Such a payout is not transferred until the case is
   * allocated or ends without a loss.
   */
  hasLineInUnallocatedDispute(payoutId: string): Promise<boolean>;
  /**
   * Whether a sale line of the payout belongs to an invoice the buyer paid outside Stripe (marked
   * paid by hand, with no Stripe charge, intent or "Pay several" group behind it). A Stripe transfer
   * would pay the seller out of the platform's own balance, so such a payout is paid by hand.
   */
  hasLinePaidOutsideStripe(payoutId: string): Promise<boolean>;

  /**
   * Hold the payment's row (`FOR UPDATE`) until the surrounding transaction ends. A line for a
   * payment takes it before the payout's row, the order every refund and settlement path locks in,
   * so a path that does not already hold it cannot wait for the payment while holding the payout.
   * Re-entrant: a no-op for a transaction that already holds it.
   */
  lockPayment(paymentId: string): Promise<void>;

  /** Serialise settlement for one legal entity until the surrounding transaction ends. */
  lockSettlementForEntity(legalEntityId: string): Promise<void>;
  /**
   * Hold, until the surrounding transaction ends, the row of every payment waiting for this legal
   * entity's payout run, in payment id order (the order a payment group locks its invoices in).
   * Every refund path holds the payment row while it records the refund and charges the seller, so
   * a refund either commits before the run reads what was refunded, or waits until the sale line
   * is in place and is charged as a refund after payout. Taken after `lockSettlementForEntity`.
   * Each held payment's buyer refund record is then topped up from the previous release's refund
   * lines, as a refund path does under the same lock. Returns the ids it holds: a payment that
   * becomes payable after this is not held, so the run leaves it to the next one.
   */
  lockPendingPayments(legalEntityId: string): Promise<string[]>;
  /** Find a payout by its Stripe transfer id (webhook idempotency lookup). */
  findByStripeTransferId(stripeTransferId: string): Promise<Payout | null>;
  /** Lines for a payout, oldest-first by created_at. */
  listLines(payoutId: string): Promise<PayoutLine[]>;
  /** Find captured payments for a legal entity that are NOT already linked
   * to a payout via a `kind=sale` payout line. Used by both `previewPending`
   * and the settlement engine.
   */
  findUnlinkedCapturedPayments(legalEntityId: string): Promise<PendingPaymentRow[]>;
  /** Distinct seller legal entities that have at least one captured payment
   * not yet linked to any payout line (used by bulk settlement cron).
   */
  listLegalEntityIdsWithUnlinkedCapturedPayments(): Promise<string[]>;
  /** Find the most recent payout for a legal entity that can still take
   * lines: `scheduled` only, since once its transfer has started a line would
   * change the record but not the money sent, and not one whose last transfer
   * attempt ended with its outcome unknown (`payoutTakesLines`). Used for
   * refund, give-back and dispute lines. Returns null if no such payout exists.
   */
  findOpenPayoutForEntity(legalEntityId: string): Promise<Payout | null>;
  /**
   * Every scheduled payout of the seller, locked (`FOR UPDATE`) in creation order, as one position.
   * Take it after `lockOpenPayoutSlot`, so two callers never both find none and both create one.
   */
  findOpenPayoutPosition(legalEntityId: string): Promise<OpenPayoutPositionRow>;
  /**
   * The sellers with a line held for their next payout. A seller whose last payout was being paid
   * when a refund or dispute line arrived has nothing else waiting, so a run still has to visit
   * them to open the payout those lines join.
   */
  listLegalEntityIdsWithHeldLines(): Promise<string[]>;
  /** Whether a line is held for this seller's next payout. */
  hasHeldLines(legalEntityId: string): Promise<boolean>;
  /** A line wherever it is (on a payout or held), or null. */
  findLineLocation(lineId: string): Promise<PayoutLineLocationRow | null>;
  /** The payout as the freeze rule reads it, its row locked until the transaction ends. */
  findPayoutFreezeFacts(payoutId: string): Promise<PayoutFreezeRow | null>;
  /**
   * Whether the payout went through the one-transfer-per-sale send: pay was pressed on it, or it
   * has a transfer that send wrote (not the single legacy row a payout paid before it carries).
   * The single-transfer path refuses such a payout in every state.
   */
  hasLineTransfers(payoutId: string): Promise<boolean>;
  /** The payout's money movements, for the double-pay guard. */
  listDisbursementsOfPayout(payoutId: string): Promise<PayoutDisbursementRow[]>;
  /** How much Stripe has taken back of the payout's transfers, in pence (zero when none). */
  sumReversedOfPayout(payoutId: string): Promise<number>;
  /** Whether the payment's dispute or buyer refund is still open, and whether a dispute was lost. */
  findPaymentOpenFacts(paymentId: string): Promise<PaymentOpenFacts>;
  /** Whether the payment's sale line is held for this seller's next payout. */
  hasHeldSaleLine(legalEntityId: string, paymentId: string): Promise<boolean>;
  /**
   * Take the refund and dispute lines held for the seller while their last payout was frozen into
   * the payout that is open now, a line the payout already has for the same payment and kind being
   * added to. Call it only under the seller's slot and the payout's row; the caller works the
   * payout's figures again. Returns the lines taken.
   */
  takeBackHeldLines(legalEntityId: string, payoutId: string): Promise<string[]>;
  /**
   * What is held for each seller's next payout: how many lines and their amount (negative when more
   * is owed back than is waiting). For one seller, or every seller with something held. Read only.
   */
  listHeldLineTotals(
    legalEntityId?: string,
  ): Promise<{ legalEntityId: string; lines: number; amount: string }[]>;
  /**
   * The hammer, commission and VAT on commission of the lot sales on the payout, added up from
   * their seller-terms snapshots; null when no sale line has a snapshot.
   */
  sumSellerTermsOfPayout(payoutId: string): Promise<PayoutSellerTermsTotals | null>;
  /**
   * Hold (`FOR UPDATE`), until the surrounding transaction ends, every payout that can take lines
   * (as `findOpenPayoutForEntity` reads them) for these legal entities, in one global order: legal
   * entity id, then payout id. A transaction that moves payouts for several sellers takes this
   * before it changes any, so two such transactions over the same sellers queue on the first payout
   * instead of each holding one the other needs. Take it after the payments, as every line does.
   */
  lockOpenPayoutsForEntities(legalEntityIds: readonly string[]): Promise<void>;
  /** Check if a payout line with the given sourceEventId already exists.
   * Used for idempotency in webhook handlers.
   */
  lineExistsForSourceEvent(sourceEventId: string): Promise<boolean>;
  /** The line (on a payout or held) a source event produced, or null. */
  findLineIdBySourceEvent(sourceEventId: string): Promise<string | null>;
  /** The buyer refunds the seller's ledger has answered for, for a payment, in PENCE (positive).
   * A refund line records the buyer's refund it answers for (negative on a line giving back a
   * failed refund); one written before that was recorded answers for its own amount, with its
   * sign. The lines are added up with their sign, so a give-back cancels the charge it reverses.
   * Used by the `charge.refunded` webhook to compute per-event refund
   * delta because Stripe's `amount_refunded` field is cumulative across all refunds.
   */
  sumRefundLineCentsForPayment(paymentId: string): Promise<number>;
  /** What a refund of the payment is charged back to the seller from. */
  findSellerClawbackFacts(paymentId: string): Promise<SellerClawbackFacts>;
  /** Existing adjustment line for a payment on a specific payout (refund/dispute aggregation). */
  findLineForPaymentAndKind(
    payoutId: string,
    paymentId: string,
    kind: PayoutLineKind,
  ): Promise<PayoutLine | null>;
}

export interface IPayoutWriteRepository {
  /** Insert a payout row (no lines). */
  create(input: CreatePayoutInput): Promise<Payout>;
  /**
   * Serialise finding or creating the seller's open payout until the surrounding transaction ends.
   * Taken after the payment rows and before the payout rows, in every path that opens a payout
   * (a run, a refund or a dispute line), so two of them never each create one.
   */
  lockOpenPayoutSlot(legalEntityId: string): Promise<void>;
  /** Move the end of an open payout's period forward as it takes more lines. */
  extendPeriodEnd(payoutId: string, periodEnd: Date): Promise<void>;
  /**
   * Put a refund, dispute or similar line on the seller's record, held for the next payout that
   * opens, because their payout is frozen and takes no line. Idempotent per payment, kind and
   * event. Returns whether a line was added.
   */
  holdLine(input: HoldLineInput): Promise<boolean>;
  /**
   * Join the seller's held lines to the payout just opened, so nothing waits longer than the
   * payout that was being paid: a held sale (with every line held for the same payment, which nets
   * with it) once its dispute and buyer refund are closed, and any other line unless the sale it
   * belongs to is still held. Returns how many lines joined.
   */
  joinHeldLinesToPayout(legalEntityId: string, payoutId: string): Promise<number>;
  /**
   * Move a payment's sale line, and every refund or dispute line for it on the same payout, off the
   * payout and hold them for the seller's next one. A line the seller already has held for the same
   * payment and kind is added to. Returns the lines moved.
   */
  holdLinesOfPayment(input: {
    payoutId: string;
    paymentId: string;
    legalEntityId: string;
    cause: "dispute" | "refund" | "staff";
    reason: string;
  }): Promise<string[]>;
  /**
   * Move every line held for the seller for this payment onto the payout, a line the payout already
   * has for the same payment and kind being added to. Returns the lines moved.
   */
  joinHeldLinesOfPayment(input: {
    legalEntityId: string;
    paymentId: string;
    payoutId: string;
  }): Promise<string[]>;
  /** Insert one payout line and return the row. */
  insertLine(input: InsertPayoutLineInput): Promise<PayoutLine>;
  /** Insert a sale line; returns null when the payment is already settled elsewhere. */
  tryInsertSaleLine(input: InsertPayoutLineInput): Promise<PayoutLine | null>;
  /** persist Xero ACCPAY bill id after worker/API projection. */
  updateXeroBillId(payoutId: string, xeroBillId: string): Promise<void>;
  /** Update only the totals on a payout (used after appending an
   * adjustment line). Returns the updated row.
   */
  updateTotals(
    payoutId: string,
    totals: {
      grossAmount: string;
      platformFee: string;
      netAmount: string;
      sellerTermsTotals?: PayoutSellerTermsTotals | null;
    },
  ): Promise<Payout>;
  /** Transition the payout's status (and processedAt + stripeTransferId
   * when paid). Returns the updated row.
   */
  updateStatus(
    payoutId: string,
    patch: {
      status: Payout["status"];
      stripeTransferId?: string | null;
      processedAt?: Date | null;
      failureReason?: string | null;
      /** How a payout that is now paid was paid. */
      paidMethod?: "stripe" | "outside_stripe" | "none";
    },
  ): Promise<Payout>;
  /** Compare-and-set status transition; returns null when `expectedStatus` no longer matches. */
  updateStatusIfCurrent(
    payoutId: string,
    expectedStatus: Payout["status"],
    patch: {
      status: Payout["status"];
      stripeTransferId?: string | null;
      processedAt?: Date | null;
      failureReason?: string | null;
      /** How a payout that is now paid was paid. */
      paidMethod?: "stripe" | "outside_stripe" | "none";
    },
  ): Promise<Payout | null>;
  /** Update Stripe Connect reconciliation fields and recompute net amount when
   * a Stripe fee is supplied.
   */
  reconcileStripeTransfer(payoutId: string, patch: ReconcileStripeTransferPatch): Promise<Payout>;
  /** persist Spaces URL after PDF generation; clears prior generation error. */
  setStatementUrl(payoutId: string, statementUrl: string): Promise<void>;
  /** terminal failure message after job retries exhausted. */
  setStatementGenerationError(payoutId: string, message: string): Promise<void>;
  /** clear error when re-enqueuing generation (e.g. admin retry). */
  clearStatementGenerationError(payoutId: string): Promise<void>;
  /** Update an existing payout line amount (used when aggregating partial refunds). */
  updateLineAmount(
    lineId: string,
    amount: string,
    sourceEventId?: string | null,
    buyerRefundPence?: number | null,
  ): Promise<PayoutLine>;
}

export interface IPayoutLifecycleRepository {
  /** `scheduled` payouts with positive net and no `stripe_transfer_id` yet —
   * includes rows awaiting a Connect transfer retry after a transient failure.
   */
  listScheduledPayoutsAwaitingTransfer(limit?: number): Promise<Payout[]>;
  /** `scheduled` payouts with a negative net and no `stripe_transfer_id`: a refund or dispute
   * line that found no open payout made a payout of its own. Nothing is sent for them; the payout
   * run moves each one still negative to `clawback_pending`. Oldest first.
   */
  listScheduledPayoutsWithNegativeNet(limit?: number): Promise<Payout[]>;
}

export type AdminPayoutListSummary = {
  total: number;
  scheduled: number;
  inTransit: number;
  paid: number;
  failed: number;
  reversed: number;
  clawbackPending: number;
  /** Payouts held because Stripe already has a transfer staff must resolve. */
  transferBlocked: number;
  /** Payouts still `sending` flagged because a transfer has been unknown for a day. */
  needsAttention: number;
  totalNet: string;
  readiness: {
    inFlightCount: number;
    missingTransferRefCount: number;
    withFailureReasonCount: number;
    withStatementErrorCount: number;
    clawbackCount: number;
    failedCount: number;
    reversedCount: number;
    blockerPayoutCount: number;
  };
};

export interface IPayoutAnalyticsRepository {
  countMatching(filter: Omit<ListPayoutsFilter, "limit" | "offset">): Promise<number>;
  /** Filtered aggregate counts and settlement-readiness metrics for admin list KPIs. */
  summarizeMatching(
    filter: Omit<ListPayoutsFilter, "limit" | "offset">,
  ): Promise<AdminPayoutListSummary>;
  /** UTC day counts for admin KPI trends (created_at >= rangeStart). */
  countCreatedAtByDay(rangeStart: Date): Promise<Map<string, number>>;
}

/** Who processed a payout: the separation-of-duty facts its reversal depends on. */
export interface IPayoutProcessorReader {
  /**
   * Everyone who acted on the payout before any reversal: created the settlement, adjusted it or
   * marked it paid. Each person once; system actions are not listed.
   */
  listProcessorUserIds(payoutId: string): Promise<string[]>;
}

/** Full payout persistence port — composite of segregated read/write/lifecycle/analytics slices (ISP). */
export interface IPayoutRepository
  extends IPayoutReadRepository,
    IPayoutWriteRepository,
    IPayoutLifecycleRepository,
    IPayoutAnalyticsRepository {}
