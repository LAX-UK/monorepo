import { PayoutRecoveryService } from "@auction/finance-runtime";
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
  });
}

/**
 * Records the reversals Stripe reports for a transfer. The seller's account is told only when the
 * reversal takes back the whole payout, after it commits; a partial reversal tells no one.
 */
export async function recordTransferReversals(
  deps: PayoutServiceDeps,
  input: RecordTransferReversalsInput,
): Promise<StripeTransferReversalsOutcome> {
  const result = await payoutRecoveryService(deps).recordTransferReversals(input);
  if (result.state === "unknown_transfer") return { known: false, recorded: 0 };
  if (result.becameReversed) await deps.problemNotifier?.payoutProblem(result.payout);
  return { known: true, recorded: result.recorded.length };
}
