/**
 * What recording a Stripe transfer reversal, and money a seller paid back, reads and writes beside
 * the payout ledger (migration 0431). A payout's lines, totals and statuses stay on
 * `IPayoutRepository`; this port holds the transfer, request and recovery records, so the two
 * change for different reasons.
 */

/** A Stripe transfer to a seller, as a reversal reads it. */
export type TransferDisbursementRow = {
  id: string;
  payoutId: string;
  /** The seller the payout belongs to. */
  legalEntityId: string;
  amountMinor: number;
  /** How much of it Stripe has taken back so far, in pence. */
  reversedMinor: number;
};

/** A transfer's amount and how much of it was taken back. */
export type TransferReversalFacts = { amountMinor: number; reversedMinor: number };

export type RecordReversalInput = {
  disbursementId: string;
  stripeReversalId: string;
  amountMinor: number;
  /** The Stripe event that reported it; absent when staff asked Stripe for it. */
  stripeEventId?: string | null;
  /** The staff member who asked Stripe for it; absent when Stripe or the bank made it. */
  requestedByUserId?: string | null;
  /** Already counted in the transfer's total before it was recorded: no credit was made. */
  legacy?: boolean;
};

export type RecordRecoveryInput = {
  legalEntityId: string;
  payoutId: string;
  amountMinor: number;
  receivedOn: string;
  method: "bank_transfer" | "cheque" | "other";
  methodOther: string | null;
  reference: string;
  note: string | null;
  recordedByUserId: string;
};

/** Staff asking Stripe to reverse part of a transfer, reserved before Stripe is asked. */
export type ReversalRequestRow = {
  id: string;
  disbursementId: string;
  amountMinor: number;
  requestedByUserId: string;
  /** The key sent to Stripe with the request. */
  idempotencyKey: string;
  status: "open" | "settled" | "cancelled";
};

export type ReserveReversalInput = {
  disbursementId: string;
  amountMinor: number;
  requestedByUserId: string;
  idempotencyKey: string;
};

export interface IPayoutRecoveryRepository {
  /** The Stripe transfer's money movement, by its transfer ID; null when none is recorded. */
  findTransferDisbursement(stripeTransferId: string): Promise<TransferDisbursementRow | null>;
  /**
   * Records the one money movement a payout paid before per-line transfers existed, for the transfer
   * it was paid by. Does nothing when the transfer or the payout already has one.
   */
  ensureLegacyTransferDisbursement(input: {
    payoutId: string;
    stripeTransferId: string;
    amountMinor: number;
  }): Promise<void>;
  /** The transfer's money movement with its row locked until the transaction ends. */
  lockTransferDisbursement(disbursementId: string): Promise<TransferDisbursementRow | null>;
  /** Which of these Stripe reversal IDs are recorded, on any transfer. */
  findRecordedReversalIds(reversalIds: readonly string[]): Promise<Set<string>>;
  /** What the transfer's recorded reversals add up to, in pence. */
  sumRecordedReversals(disbursementId: string): Promise<number>;
  /** Records a reversal once; false when its Stripe ID is already recorded. */
  recordReversal(input: RecordReversalInput): Promise<boolean>;
  /** Adds to what a transfer has had taken back. Refused by the database beyond its amount. */
  addReversedAmount(disbursementId: string, amountMinor: number): Promise<void>;
  /** The transfers a payout paid through Stripe that still count: not failed, not voided. */
  listTransferFactsOfPayout(payoutId: string): Promise<TransferReversalFacts[]>;
  /** Records money received from a seller; null when that reference is already recorded. */
  recordRecovery(input: RecordRecoveryInput): Promise<string | null>;
  /**
   * Writes a request to reverse part of a transfer, or finds the one already written for this key
   * that is open or settled, so asking again for the same thing never reserves twice. After a
   * request was cancelled, asking again writes a new one under a new key.
   */
  reserveReversal(input: ReserveReversalInput): Promise<ReversalRequestRow>;
  /** The request for this key that is open or settled, if one was written; cancelled ones are not live. */
  findLiveReversalRequest(idempotencyKey: string): Promise<ReversalRequestRow | null>;
  /** One request, by its ID. */
  findReversalRequest(requestId: string): Promise<ReversalRequestRow | null>;
  /**
   * What the seller's open requests reserve, in pence, apart from one request (the one being
   * recorded, which is what they reserved it for).
   */
  sumOpenReversalRequests(legalEntityId: string, exceptRequestId?: string): Promise<number>;
  /** What the transfer's open requests reserve, in pence. */
  sumOpenReversalRequestsOfTransfer(disbursementId: string): Promise<number>;
  /** Settles an open request with the reversal it asked for; false when it was not open. */
  settleReversalRequest(requestId: string, stripeReversalId: string): Promise<boolean>;
  /** Cancels an open request that Stripe refused or that was never sent; false when not open. */
  cancelReversalRequest(requestId: string): Promise<boolean>;
}
