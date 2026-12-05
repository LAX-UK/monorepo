import { Counter, type Registry } from "prom-client";
import type { AutomaticPayoutRunOutcome } from "../jobs/automatic-payout-run.js";

const automaticRunTotal = new Counter({
  name: "payout_automatic_run_total",
  help: "Scheduled bulk payout runs by outcome (completed, deferred, refused, skipped, partly_failed, failed)",
  labelNames: ["outcome"] as const,
});

export function bindPayoutAutomaticRunMetrics(reg: Registry): void {
  reg.registerMetric(automaticRunTotal);
}

export function recordAutomaticPayoutRun(outcome: AutomaticPayoutRunOutcome): void {
  automaticRunTotal.inc({ outcome });
}
