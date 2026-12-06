import type { Database } from "@auction/db";
import type { IUnappliedMoneyRecorder } from "@auction/finance-runtime";
import type { ITransactionRunner } from "@auction/persistence/interfaces";
import type { AppLogger } from "../../lib/logger.js";

/**
 * Finance is told, and the ops inbox copied, when Stripe took money back from a seller and the
 * payout ledger could not say so. Nothing is dropped silently: each alert is a finance task through
 * the same path as other money that could not be applied, one per reversal however often reported.
 */
export interface IPayoutReversalAlerts {
  /** A reversal that could not be recorded: an unknown transfer, or figures that do not add up. */
  notRecorded(input: {
    stripeTransferId: string;
    payoutId?: string | undefined;
    reversalId?: string | undefined;
    amountMinor: number;
    cause: string;
  }): Promise<void>;
  /**
   * A reversal that cleared nothing the seller owes and is held for a finance decision. Written in
   * the transaction that holds the line, so neither can be lost without the other.
   */
  unmatchedInTx(
    tx: Database,
    input: { stripeTransferId: string; reversalId: string; amountMinor: number },
  ): Promise<void>;
}

export class PayoutReversalAlerts implements IPayoutReversalAlerts {
  constructor(
    private readonly log: Pick<AppLogger, "error" | "warn">,
    private readonly runner: ITransactionRunner,
    private readonly unappliedMoney: Pick<IUnappliedMoneyRecorder, "record">,
  ) {}

  async notRecorded(input: {
    stripeTransferId: string;
    payoutId?: string | undefined;
    reversalId?: string | undefined;
    amountMinor: number;
    cause: string;
  }): Promise<void> {
    this.log.error(
      {
        stripeTransferId: input.stripeTransferId,
        payoutId: input.payoutId,
        reversalId: input.reversalId,
        amountMinor: input.amountMinor,
        cause: input.cause,
      },
      "A Stripe reversal of a seller transfer could not be recorded",
    );
    await this.runner.runInTransaction((tx) =>
      this.record(tx, "payout_reversal_not_recorded", input),
    );
  }

  async unmatchedInTx(
    tx: Database,
    input: { stripeTransferId: string; reversalId: string; amountMinor: number },
  ): Promise<void> {
    this.log.warn(
      {
        stripeTransferId: input.stripeTransferId,
        reversalId: input.reversalId,
        amountMinor: input.amountMinor,
      },
      "A Stripe reversal of a seller transfer cleared nothing owed and is held for finance",
    );
    await this.record(tx, "payout_reversal_unmatched", input);
  }

  private async record(
    tx: Database,
    reason: "payout_reversal_not_recorded" | "payout_reversal_unmatched",
    input: { stripeTransferId: string; reversalId?: string | undefined; amountMinor: number },
  ): Promise<void> {
    await this.unappliedMoney.record(
      tx,
      {
        reason,
        paymentId: null,
        paymentGroupId: null,
        stripePaymentIntentId: null,
        stripeChargeId: null,
        stripeCustomerId: null,
        // One task per reversal (or per transfer when the reversal is unknown), however often reported.
        stripeEventId: `payout_reversal:${input.stripeTransferId}:${input.reversalId ?? "all"}`,
        amountCents: input.amountMinor,
        currency: "GBP",
      },
      null,
    );
  }
}
