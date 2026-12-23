import { decideAutomaticPayoutRun } from "@auction/finance-runtime";
import type { FinanceCronDispatchContext } from "../finance/finance-cron-dispatch.js";
import { PayoutSettlementDisabledError } from "../finance/worker-bulk-payout-settlement.js";
import {
  type AutomaticPayoutRunOutcome,
  AutomaticPayoutRunPartlyFailedError,
  AutomaticPayoutRunRefusedError,
  AutomaticPayoutRunSkippedError,
} from "./automatic-payout-run.js";
import { InternalCronRefusedError, postInternalCronJob } from "./post-internal-cron-job.js";

type RunResult = { transfers?: { summary?: { byOutcome?: Record<string, number> } } };
type RunLog = FinanceCronDispatchContext["log"];

/** Failed transfers in a run's answer: the worker's own result, or the API's `{ data }` body. */
function failedTransferCount(answer: unknown): number {
  const result = answer as (RunResult & { data?: RunResult }) | null | undefined;
  const transfers = result?.transfers ?? result?.data?.transfers;
  return transfers?.summary?.byOutcome?.transfer_failed ?? 0;
}

function failIfPartlyFailed(answer: unknown, log: RunLog): void {
  const failed = failedTransferCount(answer);
  if (failed > 0) {
    log.error({ failedTransfers: failed }, "bulk_payout_settlement_partly_failed");
    throw new AutomaticPayoutRunPartlyFailedError(failed);
  }
}

function skipped(reason: string, log: RunLog): never {
  log.error({ reason }, "bulk_payout_settlement_skipped");
  throw new AutomaticPayoutRunSkippedError(reason);
}

/**
 * The scheduled (automatic) bulk payout run. Staff-initiated settlements do not come through here.
 *
 * Only a run that actually completed (or waited on another run's lock) returns. A run that is
 * refused because automatic payouts are off, that did nothing because payouts are switched off
 * elsewhere, or that fails in whole or part, throws, so the cron
 * monitor and the metrics never see it as healthy. A job queued before automatic payouts were
 * switched off is refused, never run.
 */
export async function runBulkPayoutSettlementJob(opts: {
  financeCron: FinanceCronDispatchContext;
  automaticSettlementEnabled: boolean;
}): Promise<Extract<AutomaticPayoutRunOutcome, "completed" | "deferred">> {
  const { log } = opts.financeCron;
  const decision = decideAutomaticPayoutRun({ automaticEnabled: opts.automaticSettlementEnabled });
  if (!decision.allowed) {
    log.error(
      { reason: decision.reason },
      "bulk_payout_settlement_refused: automatic payout settlement is off; payouts are sent from the dashboard",
    );
    throw new AutomaticPayoutRunRefusedError();
  }
  const workerOwns =
    opts.financeCron.env.FINANCE_CRON_EXECUTION_OWNER === "worker" &&
    !opts.financeCron.env.FINANCE_CRON_API_ROLLBACK &&
    opts.financeCron.handlers != null;

  if (workerOwns) {
    let outcome: unknown;
    try {
      outcome = await opts.financeCron.handlers?.runBulkPayoutSettlement();
    } catch (error) {
      if (error instanceof PayoutSettlementDisabledError)
        skipped("payout_settlement_disabled", log);
      throw error;
    }
    if (
      outcome &&
      typeof outcome === "object" &&
      "deferred" in outcome &&
      (outcome as { deferred?: boolean }).deferred
    ) {
      log.warn(
        { reason: (outcome as { reason?: string }).reason ?? "settlement_already_running" },
        "bulk_payout_settlement_deferred",
      );
      return "deferred";
    }
    failIfPartlyFailed(outcome, log);
    return "completed";
  }

  try {
    const post = await postInternalCronJob({
      apiBaseUrl: opts.financeCron.env.API_INTERNAL_BASE_URL,
      cronSecret: opts.financeCron.cronSecret,
      log,
      path: "bulk-payout-settlement",
      treat409AsSuccess: true,
    });
    if (post.outcome === "deferred") {
      log.warn({ reason: post.reason }, "bulk_payout_settlement_deferred");
      return "deferred";
    }
    if (post.outcome === "skipped") skipped(post.reason, log);
    failIfPartlyFailed("body" in post ? post.body : undefined, log);
    return "completed";
  } catch (error) {
    // The API refused (its own setting is off): the same refusal as a run refused here.
    if (error instanceof InternalCronRefusedError) throw new AutomaticPayoutRunRefusedError();
    throw error;
  }
}
