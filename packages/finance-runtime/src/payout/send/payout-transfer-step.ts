import {
  isBalanceInsufficient,
  isDefiniteStripeRefusal,
  lineTransferMetadata,
  payoutTransferGroup,
} from "@auction/domain";
import type { SendDisbursement } from "@auction/persistence/interfaces";
import {
  createConnectTransfer,
  decideLineTransfer,
  lineTransferBlockMessage,
} from "@auction/stripe-connect";
import type Stripe from "stripe";
import StripeSdk from "stripe";
import { executeWithStripeRetries } from "../../stripe/stripe-retries.js";
import { boundedTransferClient } from "./bounded-transfer-client.js";

/**
 * What asking Stripe for one transfer came to. Exactly one of:
 * - `created`: the transfer exists (made now, or found already made: `adopted`);
 * - `refused`: Stripe said for certain that it will not make it, so none exists;
 * - `unknown`: Stripe may hold the transfer (a timeout, a server error, a key clash, or a transfer
 *   found that cannot be adopted): it is reconciled, never made again under a new key;
 * - `lookup_failed`: Stripe could not be asked what it holds, so nothing was created and the row
 *   stays pending to be tried again with the same key.
 */
export type TransferStepResult =
  | { kind: "created"; transferId: string; adopted: boolean }
  | { kind: "refused"; code: string; message: string; balanceInsufficient: boolean }
  | { kind: "unknown"; cause: "blocked" | "outcome_unknown"; message: string }
  | { kind: "lookup_failed"; message: string };

/** Runs a Stripe request, trying again after a dropped connection with the same idempotency key. */
export type StripeRetry = <T>(run: () => Promise<T>) => Promise<T>;

export type TransferStepInput = {
  disbursement: SendDisbursement;
  legalEntityId: string;
  destinationAccountId: string;
  currency: string;
};

const errorCodeOf = (error: unknown): string =>
  (error as { code?: string } | null)?.code ?? "unknown";

const errorMessageOf = (error: unknown): string =>
  error instanceof Error ? error.message : "Transfer failed";

/**
 * Looks at what Stripe holds in the payout's transfer group for this line, then creates the
 * transfer only when it holds none, under the row's own idempotency key. No lock is held: the row
 * was written before this is called, and its outcome is recorded after.
 */
export async function runTransferStep(
  stripe: Stripe,
  input: TransferStepInput,
  retry: StripeRetry = executeWithStripeRetries,
): Promise<TransferStepResult> {
  const { disbursement } = input;
  const client = boundedTransferClient(stripe);
  const transferGroup = payoutTransferGroup(disbursement.payoutId);
  let decision: Awaited<ReturnType<typeof decideLineTransfer>>;
  try {
    decision = await retry(() =>
      decideLineTransfer(client, {
        transferGroup,
        payoutId: disbursement.payoutId,
        destinationAccountId: input.destinationAccountId,
        amountMinor: disbursement.amountMinor,
        currency: input.currency,
        lineId: disbursement.lineId,
      }),
    );
  } catch (error) {
    if (!(error instanceof StripeSdk.errors.StripeError)) throw error;
    return { kind: "lookup_failed", message: errorMessageOf(error) };
  }
  if (decision.kind === "block") {
    return { kind: "unknown", cause: "blocked", message: lineTransferBlockMessage(decision) };
  }
  if (decision.kind === "adopt") {
    // A transfer another attempt of this line made is not ours to take: a person looks.
    const owner = decision.transfer.disbursementId;
    if (owner !== null && owner !== disbursement.id) {
      return {
        kind: "unknown",
        cause: "blocked",
        message: `transfer_blocked: made_by_another_attempt (${decision.transfer.id})`,
      };
    }
    return { kind: "created", transferId: decision.transfer.id, adopted: true };
  }
  const idempotencyKey = disbursement.idempotencyKey;
  if (!idempotencyKey) {
    return { kind: "unknown", cause: "blocked", message: "transfer_blocked: no_idempotency_key" };
  }
  try {
    const transfer = await retry(() =>
      createConnectTransfer(client, {
        amountMinor: disbursement.amountMinor,
        currency: input.currency,
        destinationAccountId: input.destinationAccountId,
        transferGroup,
        ...(disbursement.sourceChargeId ? { sourceChargeId: disbursement.sourceChargeId } : {}),
        metadata: lineTransferMetadata({
          payoutId: disbursement.payoutId,
          legalEntityId: input.legalEntityId,
          disbursementId: disbursement.id,
          lineId: disbursement.lineId,
        }),
        idempotencyKey,
      }),
    );
    return { kind: "created", transferId: transfer.id, adopted: false };
  } catch (error) {
    if (!(error instanceof StripeSdk.errors.StripeError)) throw error;
    if (isDefiniteStripeRefusal(error)) {
      return {
        kind: "refused",
        code: errorCodeOf(error),
        message: errorMessageOf(error),
        balanceInsufficient: isBalanceInsufficient(error),
      };
    }
    return { kind: "unknown", cause: "outcome_unknown", message: errorMessageOf(error) };
  }
}

/**
 * What a lookup alone finds for a transfer whose outcome is unknown:
 * - `found`: Stripe holds it; adopt it;
 * - `not_found`: Stripe's whole list for the payout holds nothing for the line (proves nothing on
 *   its own: the request may still be in flight, so only a settled period turns it into a refusal);
 * - `blocked`: Stripe holds something that cannot be adopted;
 * - `lookup_failed`: Stripe could not be asked, so nothing is known.
 */
export type UnknownTransferLookup =
  | { kind: "found"; transferId: string }
  | { kind: "not_found" }
  | { kind: "blocked"; message: string }
  | { kind: "lookup_failed" };

export async function lookUpUnknownTransfer(
  stripe: Stripe,
  input: TransferStepInput,
  retry: StripeRetry = executeWithStripeRetries,
): Promise<UnknownTransferLookup> {
  const { disbursement } = input;
  const client = boundedTransferClient(stripe);
  try {
    const decision = await retry(() =>
      decideLineTransfer(client, {
        transferGroup: payoutTransferGroup(disbursement.payoutId),
        payoutId: disbursement.payoutId,
        destinationAccountId: input.destinationAccountId,
        amountMinor: disbursement.amountMinor,
        currency: input.currency,
        lineId: disbursement.lineId,
      }),
    );
    if (decision.kind === "adopt") {
      const owner = decision.transfer.disbursementId;
      if (owner !== null && owner !== disbursement.id) {
        return {
          kind: "blocked",
          message: `transfer_blocked: made_by_another_attempt (${decision.transfer.id})`,
        };
      }
      return { kind: "found", transferId: decision.transfer.id };
    }
    if (decision.kind === "block") {
      return { kind: "blocked", message: lineTransferBlockMessage(decision) };
    }
    return { kind: "not_found" };
  } catch (error) {
    if (!(error instanceof StripeSdk.errors.StripeError)) throw error;
    return { kind: "lookup_failed" };
  }
}
