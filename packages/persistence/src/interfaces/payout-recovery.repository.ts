/**
 * What recording a Stripe transfer reversal, and money a seller paid back, reads and writes beside
 * the payout ledger (migration 0431). A payout's lines, totals and statuses stay on
 * `IPayoutRepository`; this port holds the transfer and recovery records, so the two change for
 * different reasons.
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
  /** Records a reversal once; false when its Stripe ID is already recorded. */
  recordReversal(input: RecordReversalInput): Promise<boolean>;
  /** Adds to what a transfer has had taken back. Refused by the database beyond its amount. */
  addReversedAmount(disbursementId: string, amountMinor: number): Promise<void>;
  /** Links a recorded reversal to the credit line it put on the seller's ledger. */
  attachReversalLine(stripeReversalId: string, lineId: string): Promise<void>;
  /** The transfers a payout paid through Stripe that still count: not failed, not voided. */
  listTransferFactsOfPayout(payoutId: string): Promise<TransferReversalFacts[]>;
  /** Records money received from a seller; null when that reference is already recorded. */
  recordRecovery(input: RecordRecoveryInput): Promise<string | null>;
  /** Links recorded money received to the credit line it put on the seller's ledger. */
  attachRecoveryLine(recoveryId: string, lineId: string): Promise<void>;
  /** The line (on a payout or held) a Stripe event or reversal produced, or null. */
  findLineIdBySourceEvent(sourceEventId: string): Promise<string | null>;
}
