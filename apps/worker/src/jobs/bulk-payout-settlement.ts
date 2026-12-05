import { decideAutomaticPayoutRun } from "@auction/finance-runtime";
import type { FinanceCronDispatchContext } from "../finance/finance-cron-dispatch.js";
import {
  type AutomaticPayoutRunOutcome,
  AutomaticPayoutRunPartlyFailedError,
  AutomaticPayoutRunRefusedError,
} from "./automatic-payout-run.js";
import { InternalCronRefusedError, postInternalCronJob } from "./post-internal-cron-job.js";

function failedTransferCount(outcome: unknown): number {
  const byOutcome = (
    outcome as { transfers?: { summary?: { byOutcome?: Record<string, number> } } }
  )?.transfers?.summary?.byOutcome;
  return byOutcome?.transfer_failed ?? 0;
}

/**
 * The scheduled (automatic) bulk payout run. Staff-initiated settlements do not come through here.
 *
 * Only a run that actually completed (or waited on another run's lock) returns. A run that is
 * refused because automatic payouts are off, or that fails in whole or part, throws, so the cron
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
    const outcome = await opts.financeCron.handlers?.runBulkPayoutSettlement();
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
    const failed = failedTransferCount(outcome);
    if (failed > 0) {
      log.error({ failedTransfers: failed }, "bulk_payout_settlement_partly_failed");
      throw new AutomaticPayoutRunPartlyFailedError(failed);
    }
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
    return "completed";
  } catch (error) {
    // The API refused (its own setting is off): the same refusal as a run refused here.
    if (error instanceof InternalCronRefusedError) throw new AutomaticPayoutRunRefusedError();
    throw error;
  }
}
