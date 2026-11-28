import type { HeroStateVM } from "@/components/sections/home/home-view-models";
import { atgDisplayListLot } from "@/lib/catalog/atg-catalog-display";
import { isPublicLotStatus } from "@/lib/catalog/public-catalog-visibility";
import type { Lot } from "@auction/types";
import type { HomeUrgencySection } from "./get-home-data.types";

/**
 * Whether a lot belongs on the home strips. A lot run on ATG is a LAX draft, so it is read by the
 * status its ATG state gives it: open or upcoming belong, closed ones do not. Every other lot
 * follows the public catalogue rule.
 */
function isHomePoolLot(lot: Lot): boolean {
  if (lot.atgSaleState) return lot.status === "active" || lot.status === "scheduled";
  return isPublicLotStatus(lot.status);
}

/** Merge active + scheduled lots for lower home strips; active order preserved first. */
export function buildHomeCatalogLotPool(activeLots: Lot[], scheduledLots: Lot[]): Lot[] {
  const seen = new Set<string>();
  const merged: Lot[] = [];
  for (const raw of [...activeLots, ...scheduledLots]) {
    const lot = atgDisplayListLot(raw);
    if (!isHomePoolLot(lot) || seen.has(lot.id)) continue;
    seen.add(lot.id);
    merged.push(lot);
  }
  return merged;
}

export type HomeLowerStripPickInput = {
  pool: Lot[];
  heroState: HeroStateVM;
  urgencySection: HomeUrgencySection;
};

type PickOpts = {
  /** When true, ignore the urgency strip's exclusions (second pass). */
  relaxUrgencyExclusion?: boolean;
};

/** Candidates for Editor's Picks — hero- and urgency-aware, with fallback. */
export function pickHomeLowerStripCandidates(
  input: HomeLowerStripPickInput,
  opts: PickOpts = {},
): Lot[] {
  const excludeIds = new Set<string>();

  if (input.heroState.kind === "fallbackLot" && input.heroState.lot.id !== "placeholder") {
    excludeIds.add(input.heroState.lot.id);
  }

  // Lots already in the urgency strip (ending soon, live now or upcoming) are not repeated.
  if (!opts.relaxUrgencyExclusion) {
    for (const vm of input.urgencySection.lots) {
      excludeIds.add(vm.id);
    }
  }

  const candidates = input.pool.filter((lot) => !excludeIds.has(lot.id));

  if (candidates.length === 0 && input.pool.length > 0 && !opts.relaxUrgencyExclusion) {
    return pickHomeLowerStripCandidates(input, { relaxUrgencyExclusion: true });
  }

  return candidates;
}
