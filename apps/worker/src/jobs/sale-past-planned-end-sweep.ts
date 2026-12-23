import { salePastPlannedEndWithOpenLots } from "@auction/domain";
import { Sentry } from "@auction/observability";
import type { ISalePastPlannedEndReader } from "@auction/persistence/interfaces";
import type pino from "pino";
import type { ISalePastPlannedEndAlerts } from "../saleroom/sale-past-planned-end-alerts.js";

/** More room sales overrunning at once would be unusual; the oldest are alerted first. */
const SWEEP_BATCH = 100;

export type SalePastPlannedEndSweepResult = {
  /** Sales the rule found past their end with lots open. */
  overrunning: number;
  /** Alerts raised this run: the rest had already been raised. */
  alerted: number;
  failed: number;
};

/**
 * Looks for room sales past their planned end that still have open lots, because room sales never
 * close lots by the clock, and alerts staff once per sale. It never closes anything: a person runs
 * the room or ends the sale. One sale that cannot be alerted is reported and does not stop the
 * rest; the caller then fails the job so it shows in Failed jobs and is tried again.
 */
export async function runSalePastPlannedEndSweepJob(options: {
  reader: ISalePastPlannedEndReader;
  alerts: ISalePastPlannedEndAlerts;
  log: pino.Logger;
  now?: () => Date;
}): Promise<SalePastPlannedEndSweepResult> {
  const { reader, alerts, log, now = () => new Date() } = options;
  const at = now();
  const result: SalePastPlannedEndSweepResult = { overrunning: 0, alerted: 0, failed: 0 };
  const candidates = await reader.listCandidates({ endedBefore: at, limit: SWEEP_BATCH });
  for (const candidate of candidates) {
    // The query only narrows the list: the domain rule is what decides.
    const pastEnd = salePastPlannedEndWithOpenLots({
      saleEndTime: candidate.saleEndTime,
      openLots: candidate.openLots,
      now: at,
    });
    if (!pastEnd) continue;
    result.overrunning += 1;
    try {
      if (await alerts.raise(candidate, pastEnd)) {
        result.alerted += 1;
        log.warn(
          { saleId: candidate.saleId, openLots: pastEnd.openLots },
          "sale_past_planned_end_with_open_lots",
        );
      }
    } catch (err) {
      result.failed += 1;
      log.error({ err, saleId: candidate.saleId }, "sale_past_planned_end_alert_failed");
      Sentry.captureException(err, {
        tags: { job: "sale_past_planned_end_sweep" },
        extra: { saleId: candidate.saleId },
      });
    }
  }
  log.info(result, "sale past planned end sweep done");
  return result;
}
