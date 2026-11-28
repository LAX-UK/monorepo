import type { AtgSalePhase } from "@/lib/catalog/atg-public-copy";

/** The sale's state pill when it is set by ATG's phase, not by the LAX sale status. */
export type SalePill = { label: string; dot: boolean };

/**
 * Once an ATG-run sale has started closing, "Live" would be wrong: lots close one by one and
 * then bidding is over. Both pills are neutral; only the closing one carries the dot.
 */
export function atgSalePill(phase: AtgSalePhase | null): SalePill | null {
  if (phase === "closing") return { label: "Closing now", dot: true };
  if (phase === "finished") return { label: "Bidding closed", dot: false };
  return null;
}

/**
 * The sale hero of an ATG sale that has started closing: the phase pill replaces "Live", and no
 * "Closes in" clock is left, because the lots close one by one on LAX Auctions.
 */
export function withAtgPhaseHero<T extends { isLive: boolean; endTime: string | null }>(
  hero: T,
  phase: AtgSalePhase | null,
): T & { statusPill?: SalePill } {
  const pill = atgSalePill(phase);
  return pill ? { ...hero, isLive: false, endTime: null, statusPill: pill } : hero;
}
