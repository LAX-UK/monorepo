/**
 * What sending a payout through Stripe reads and writes beside the payout ledger (migrations 0426
 * and 0432): the Stripe transfers of a payout (one `payout_disbursement` per sale line, plus at
 * most one for approved extra payments), the charges that fund them, and the approvals that allow
 * extra payments. A payout's lines, totals and status stay on `IPayoutRepository`; this port holds
 * the money movements, so the two change for different reasons.
 */

export type SendDisbursementStatus = "pending" | "created" | "failed" | "outcome_unknown";

/** One Stripe transfer of a payout, as the send reads it. */
export type SendDisbursement = {
  id: string;
  payoutId: string;
  /** The sale line it pays; `null` for the extra-payments transfer and for a legacy whole-net row. */
  lineId: string | null;
  status: SendDisbursementStatus;
  amountMinor: number;
  currency: string;
  attempt: number;
  idempotencyKey: string | null;
  stripeTransferId: string | null;
  sourceChargeId: string | null;
  failureReason: string | null;
  /** A payout paid before per-line transfers existed: one row for its whole net. */
  legacy: boolean;
  stripeConfirmedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type NewPendingDisbursement = {
  payoutId: string;
  lineId: string | null;
  amountMinor: number;
  attempt: number;
  idempotencyKey: string;
  sourceChargeId: string | null;
};

/** What Stripe's answer changes on a transfer: only these, and only from a state it may leave. */
export type SettleDisbursementPatch = {
  status: SendDisbursementStatus;
  stripeTransferId?: string | null;
  failureReason?: string | null;
  /** Stripe's `transfer.created` event confirmed the transfer. */
  confirmedAt?: Date | null;
};

export interface IPayoutSendRepository {
  /** Every Stripe transfer of the payout (including legacy rows), oldest first. */
  listStripeDisbursements(payoutId: string): Promise<SendDisbursement[]>;
  /** One transfer by its ID. */
  findDisbursement(disbursementId: string): Promise<SendDisbursement | null>;
  /** One transfer by Stripe's transfer ID. */
  findDisbursementByTransferId(stripeTransferId: string): Promise<SendDisbursement | null>;
  /**
   * Writes the transfer as `pending` before Stripe is asked. The row for this idempotency key is
   * returned when it already exists, so a job that died after writing it resumes the same row, and
   * the same key. Returns null when another live transfer already holds the line.
   */
  insertPendingDisbursement(input: NewPendingDisbursement): Promise<SendDisbursement | null>;
  /**
   * Records Stripe's answer for a transfer that is still `from` one of the given states; returns
   * null when it has already moved on (another writer, or the webhook, recorded it first).
   */
  settleDisbursement(
    disbursementId: string,
    from: ReadonlyArray<SendDisbursementStatus>,
    patch: SettleDisbursementPatch,
  ): Promise<SendDisbursement | null>;
  /** Stamps the time Stripe confirmed an already created transfer; false when it already was. */
  confirmDisbursement(disbursementId: string, at: Date): Promise<boolean>;
  /**
   * What the live transfers (created, pending or of unknown outcome) already make from each
   * charge, across every payout, in pence.
   */
  sumLiveTransfersByCharge(chargeIds: ReadonlyArray<string>): Promise<Map<string, number>>;
  /**
   * The Stripe charge that funds each payment: the payment's own, or its payment group's. A payment
   * with none is not in the map, which makes its sale payable outside Stripe only.
   */
  findChargeIdsOfPayments(paymentIds: ReadonlyArray<string>): Promise<Map<string, string>>;
  /** The lot number of each payment's lot, for the words staff read. */
  findLotLabelsOfPayments(paymentIds: ReadonlyArray<string>): Promise<Map<string, string>>;
  /** The lines of the payout a second person has approved (an extra payment's approval). */
  listApprovedLineIds(payoutId: string): Promise<Set<string>>;
  /** When pay was last pressed (the start of this send round); null when the payout is not being sent. */
  findSendRequestedAt(payoutId: string): Promise<Date | null>;
  /**
   * The transfers nobody has answered: `outcome_unknown` ones, and `pending` ones written before the
   * given time (their job died), across every payout, oldest first.
   */
  listUnresolvedDisbursements(pendingBefore: Date, limit: number): Promise<SendDisbursement[]>;
  /**
   * Payouts in `sending` whose send has not moved since the given time, oldest first, with how often
   * the sweep has queued each again and when anything last happened to it (its press, its last
   * requeue or its latest transfer change).
   */
  listStalledSends(
    olderThan: Date,
    limit: number,
  ): Promise<Array<{ id: string; requeueCount: number; lastActivityAt: Date }>>;
  /**
   * Whether the payout is `sending` and its send is not moving: nothing has touched it for
   * `SEND_STALLED_AFTER_MS` (a fresh requeue counts as activity). The sweep and the staff list read
   * the same rule.
   */
  isSendStalled(payoutId: string): Promise<boolean>;
  /** Notes that the sweep queued the send again (idempotent per call; counts every call). */
  markSendRequeued(payoutId: string): Promise<void>;
  /** Marks that a transfer has been unknown for a day, once, while the payout is `sending`. */
  markSendNeedsAttention(payoutId: string): Promise<void>;
  /**
   * Starts a new round of the send on a payout that is already `sending` (staff retry when nothing
   * is pending or unknown): lines refused in the last round are sent again.
   */
  startNewSendRound(payoutId: string): Promise<void>;
}
