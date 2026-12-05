import { DEFAULT_PAYOUT_MODES_BACKFILL_LOCK_TIMEOUT_MS } from "../payout-modes-backfill.js";
import { collectFlags } from "./backfill-cli-flags.js";
import { parseDuration } from "./backfill-payment-refund-args.js";

export type PayoutModesBackfillArgs = { apply: boolean; lockTimeoutMs: number };

/** Validates every flag before anything connects; a dry run is the default. Pure: no I/O. */
export function parsePayoutModesBackfillArgs(argv: readonly string[]): PayoutModesBackfillArgs {
  const { apply, values } = collectFlags(argv, ["lock-timeout"]);
  const timeout = values.get("lock-timeout");
  return {
    apply,
    lockTimeoutMs:
      timeout !== undefined
        ? parseDuration(timeout)
        : DEFAULT_PAYOUT_MODES_BACKFILL_LOCK_TIMEOUT_MS,
  };
}
