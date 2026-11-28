import { formatAtgMoment } from "@/lib/catalog/atg-moment";
import type { AtgSalePhase } from "@/lib/catalog/atg-public-copy";

/** The sale's state pill when it is set by ATG's phase, not by the LAX sale status. */
export type SalePill = { label: string; dot: boolean };

/**
 * The sale's state pill while an ATG-run sale is taking bids or closing. "Live" in LAX's own red
 * would claim a LAX clock and live bidding, so every phase pill is neutral: open carries the dot,
 * closing carries it too, and once bidding has finished it is plain.
 */
export function atgSalePill(phase: AtgSalePhase | null): SalePill | null {
  if (phase === "live") return { label: "Live on LAX Auctions", dot: true };
  if (phase === "closing") return { label: "Closing now", dot: true };
  if (phase === "finished") return { label: "Bidding closed", dot: false };
  return null;
}

/**
 * The pill the mobile sale bar wears in every phase before the sale is over: the phase pill, or
 * "Scheduled" before it opens, so the bar never shows a LAX "Opens in" or "Closes in" clock.
 */
export function atgSaleBarPill(phase: AtgSalePhase | null): SalePill | null {
  if (phase === "before") return { label: "Scheduled", dot: false };
  return atgSalePill(phase);
}

/**
 * The one time line a cover or card may show for an ATG-run sale, as a moment and never a LAX
 * countdown: when bidding opens, or from when lots close. Once lots are closing or the sale is
 * over there is no time to give, and the phase pill says where it stands.
 */
export function atgSaleTimeLine(
  phase: AtgSalePhase | null,
  sale: { startTime: Date | string; endTime: Date | string },
  now: Date,
): string | null {
  if (phase === "before") return `Bidding opens ${formatAtgMoment(new Date(sale.startTime), now)}`;
  if (phase === "live") return `Lots close from ${formatAtgMoment(new Date(sale.endTime), now)}`;
  return null;
}

type HeroTiming = {
  isLive: boolean;
  startTime: string | null;
  endTime: string | null;
  registrationClosesShort: string | null;
  biddingStartsShort: string | null;
  leftColumnLabel: "Preview opens" | null;
  rightColumnLabel: "Bidding starts" | null;
  liveLotsCount?: number;
};

/**
 * The sale hero of an ATG-run sale in any phase: no LAX clock ("Opens in", "Closes in"), no
 * relative opening line and no live-lot count, because bidding and timing are on LAX Auctions.
 * While it is open or closing the phase pill replaces LAX's red "Live".
 */
export function withAtgPhaseHero<T extends HeroTiming>(
  hero: T,
  phase: AtgSalePhase | null,
): T & { statusPill?: SalePill } {
  if (phase === null) return hero;
  const { liveLotsCount: _liveLots, ...rest } = hero;
  const pill = atgSalePill(phase);
  return {
    ...rest,
    isLive: false,
    startTime: null,
    endTime: null,
    registrationClosesShort: null,
    biddingStartsShort: null,
    leftColumnLabel: null,
    rightColumnLabel: null,
    ...(pill ? { statusPill: pill } : {}),
  } as T & { statusPill?: SalePill };
}
