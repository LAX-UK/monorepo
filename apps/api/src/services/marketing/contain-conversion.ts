import { recordMarketingCarriedConversionOutcome } from "../../lib/marketing-carried-conversion-metrics.js";
import type { AfterCommit } from "../interfaces/server-conversions.js";

/**
 * Runs a conversion step for a caller whose transaction must not depend on it (a payment capture,
 * a settlement, an identity approval). A thrown error is counted and dropped: nothing about the
 * error is logged, as its text can carry ids and values. The port's own savepoint keeps a failed
 * statement from poisoning the caller's transaction; this covers anything thrown outside it.
 */
export async function containConversion(
  name: "Purchase" | "CompleteRegistration",
  run: (() => Promise<AfterCommit | null>) | null | undefined,
): Promise<AfterCommit | null> {
  if (!run) return null;
  try {
    return await run();
  } catch {
    recordMarketingCarriedConversionOutcome(name, "failed");
    return null;
  }
}
