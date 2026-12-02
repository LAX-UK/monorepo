import { type LotOutcomeSource, lotOutcome } from "@/lib/lot/lot-outcome";
import type { LotQuickLookVM } from "./types";

/**
 * An ended lot's result for the quick look, read through the shared outcome helper so it is never
 * Sold here and Not sold on the card. Nothing is said while the payload does not know.
 */
export function quickLookOutcome(
  source: LotOutcomeSource,
): Pick<LotQuickLookVM, "hasWinner" | "resultPending"> {
  const outcome = lotOutcome(source);
  if (outcome === "pending") return { resultPending: true };
  if (outcome === "sold") return { hasWinner: true };
  if (outcome === "unsold") return { hasWinner: false };
  return {};
}
