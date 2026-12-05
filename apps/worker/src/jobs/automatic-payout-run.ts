import { UnrecoverableError } from "bullmq";

/** How a scheduled payout run ended. Only `completed` and `deferred` are healthy. */
export type AutomaticPayoutRunOutcome =
  | "completed"
  | "deferred"
  | "refused"
  | "partly_failed"
  | "failed";

/**
 * The run started while automatic payouts are off. It is not retried: asking again changes
 * nothing until someone switches automatic payouts on.
 */
export class AutomaticPayoutRunRefusedError extends UnrecoverableError {
  constructor() {
    super("automatic_payouts_off");
    this.name = "AutomaticPayoutRunRefusedError";
  }
}

/** Some transfers in the run failed. Not retried as a whole: the failed payouts are retried one by one. */
export class AutomaticPayoutRunPartlyFailedError extends UnrecoverableError {
  constructor(readonly failedTransfers: number) {
    super(`bulk_payout_settlement_partly_failed:${failedTransfers}`);
    this.name = "AutomaticPayoutRunPartlyFailedError";
  }
}

export function outcomeOfRunError(error: unknown): Exclude<AutomaticPayoutRunOutcome, "completed"> {
  if (error instanceof AutomaticPayoutRunRefusedError) return "refused";
  if (error instanceof AutomaticPayoutRunPartlyFailedError) return "partly_failed";
  return "failed";
}
