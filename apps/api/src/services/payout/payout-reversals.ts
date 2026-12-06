import {
  type ITransferReversalGateway,
  PayoutRecoveryService,
  type RequestTransferReversalInput,
  type RequestTransferReversalResult,
  TransferReversalError,
} from "@auction/finance-runtime";
import type {
  RecordTransferReversalsInput,
  StripeTransferReversalsOutcome,
} from "../interfaces/payout.js";
import { apiDomainEventSinkPort } from "./finance-payout-bridge.js";
import { type PayoutServiceDeps, payoutRecoveryRepoForTx } from "./payout-helpers.js";

/** The recovery rules, on the payout service's own transaction and event scope. */
export function payoutRecoveryService(deps: PayoutServiceDeps): PayoutRecoveryService {
  return new PayoutRecoveryService({
    transactionRunner: deps.transactionRunner,
    domainEventSink: apiDomainEventSinkPort(deps.domainEventSink),
    payoutRepoForTx: deps.payoutRepoForTx,
    recoveryRepoForTx: payoutRecoveryRepoForTx,
    // The finance task for a reversal held for finance is written in the transaction that holds it.
    onUnmatched: deps.reversalAlerts
      ? (tx, held) => deps.reversalAlerts?.unmatchedInTx(tx, held) ?? Promise.resolve()
      : undefined,
  });
}

const totalMinor = (reversals: ReadonlyArray<{ amountMinor: number }>) =>
  reversals.reduce((sum, reversal) => sum + reversal.amountMinor, 0);

/**
 * Records the reversals Stripe reports for a transfer. The seller's account is told only when the
 * reversal takes back the whole payout, after it commits; a partial reversal tells no one. A
 * reversal that cannot be recorded, or that clears nothing the seller owes, is never dropped
 * silently: it is logged and raised to finance.
 */
export async function recordTransferReversals(
  deps: PayoutServiceDeps,
  input: RecordTransferReversalsInput,
): Promise<StripeTransferReversalsOutcome> {
  let result: Awaited<ReturnType<PayoutRecoveryService["recordTransferReversals"]>>;
  try {
    result = await payoutRecoveryService(deps).recordTransferReversals(input);
  } catch (error) {
    if (error instanceof TransferReversalError) {
      await deps.reversalAlerts?.notRecorded({
        stripeTransferId: input.stripeTransferId,
        payoutId: input.payoutId,
        reversalId: error.reversalId,
        amountMinor: totalMinor(input.reversals),
        cause: error.code,
      });
    }
    throw error;
  }
  if (result.state === "unknown_transfer") {
    // A transfer with no payout named is not a payout transfer; one that names a payout is.
    if (input.payoutId) {
      await deps.reversalAlerts?.notRecorded({
        stripeTransferId: input.stripeTransferId,
        payoutId: input.payoutId,
        amountMinor: totalMinor(input.reversals),
        cause: "unknown_transfer",
      });
    }
    return { known: false, recorded: 0 };
  }
  if (result.becameReversed) await deps.problemNotifier?.payoutProblem(result.payout);
  return { known: true, recorded: result.recorded.length };
}

/**
 * Staff reversing part of a transfer to clear what a seller owes. A full reversal tells the seller
 * the same way the webhook does, once, after it commits.
 */
export async function requestTransferReversal(
  deps: PayoutServiceDeps,
  gateway: ITransferReversalGateway,
  input: RequestTransferReversalInput,
): Promise<RequestTransferReversalResult> {
  const result = await payoutRecoveryService(deps).requestTransferReversal(gateway, input);
  if (result.ok && result.becameReversed) await deps.problemNotifier?.payoutProblem(result.payout);
  return result;
}
