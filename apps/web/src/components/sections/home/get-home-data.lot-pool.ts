import { HOME_SECTION_LIMITS } from "@/lib/home-sections/limits";
import { allocateHomeLots } from "@auction/domain";
import type { Lot, Sale } from "@auction/types";

export type HomePageLotsInput = {
  /**
   * The hang's candidates in hanging order (the lead sale's featured lots first, then its top
   * lots). The hang claims its lots before the rail, and stays empty when fewer than
   * `HOME_HANG_MIN_WORKS` can hang.
   */
  hangLots?: readonly Lot[];
  hangLimit?: number;
  /** The lead sale's lots in the order the rail should show them. */
  railLots?: readonly Lot[];
  railLimit: number;
  /** Fewest lots that make a rail; fewer and it stays empty and claims nothing. */
  railMin: number;
  /** The rail shows whole rows: its count is rounded down to a multiple of this. */
  railRow: number;
  /** The year's notable sold lots in the order to take them, for the notable results row. */
  notableLots?: readonly Lot[];
  notableLimit?: number;
  notableMin?: number;
  /** The notable row shows whole rows, like the rail. */
  notableRow?: number;
  /** The last sale's sold lots, best first, for the results band. */
  resultsLots?: readonly Lot[];
  resultsLimit?: number;
  resultsMin?: number;
  /** The lots the hero shows or credits. They are placed first, so nothing below repeats them. */
  heroLots?: readonly Lot[];
};

/** The hang needs two works with photographs: one is already the hero's work. */
export const HOME_HANG_MIN_WORKS = 2;

/** Sale ids pinned to the home page, in `homePinOrder`. */
export function homePinnedSaleIds(
  sales: ReadonlyArray<Pick<Sale, "id" | "homePinOrder">>,
): string[] {
  return sales
    .filter((s): s is typeof s & { homePinOrder: number } => typeof s.homePinOrder === "number")
    .sort((a, b) => a.homePinOrder - b.homePinOrder)
    .map((s) => s.id);
}

/**
 * Every lot appears once on the page, by priority: the hero, the hang under it, the sale rail,
 * the results band, then the notable results. The band comes first so it keeps its four lot
 * cards (spec section 1); the notable results take the year's best of what is left.
 */
export function allocateHomePageLots(input: HomePageLotsInput): PlacedLots {
  const placed = place(input);
  const rail = Math.floor(placed.rail.length / input.railRow) * input.railRow;
  const notableRow = input.notableRow ?? 1;
  const notable = Math.floor(placed.notable.length / notableRow) * notableRow;
  if (rail === placed.rail.length && notable === placed.notable.length) return placed;
  // Lots left over from an unfinished last row go back to the pool for the sections after it.
  return place({ ...input, railLimit: rail, notableLimit: notable });
}

export type PlacedLots = { hang: Lot[]; rail: Lot[]; notable: Lot[]; results: Lot[] };

function place({
  hangLots = [],
  hangLimit = 0,
  railLots = [],
  railLimit,
  railMin,
  notableLots = [],
  notableLimit = 0,
  notableMin = 1,
  resultsLots = [],
  resultsLimit = 0,
  resultsMin = 1,
  heroLots = [],
}: HomePageLotsInput): PlacedLots {
  const slots = allocateHomeLots<Lot>([
    { key: "hero", candidates: heroLots, limit: heroLots.length },
    { key: "hang", candidates: hangLots, limit: hangLimit, min: HOME_HANG_MIN_WORKS },
    { key: "rail", candidates: railLots, limit: railLimit, min: railMin },
    { key: "results", candidates: resultsLots, limit: resultsLimit, min: resultsMin },
    { key: "notable", candidates: notableLots, limit: notableLimit, min: notableMin },
  ]);
  return {
    hang: slots.hang ?? [],
    rail: slots.rail ?? [],
    notable: slots.notable ?? [],
    results: slots.results ?? [],
  };
}

/**
 * The ids of every lot the page placed: the cover's, and each slot `allocateHomePageLots` filled.
 * It reads the slots off the result, so a section added to the allocation is claimed without
 * anyone remembering to list it. The Coming up strips leave these lots out (each lot appears once).
 */
export function claimedLotIds(placed: PlacedLots, coverLots: readonly Lot[]): Set<string> {
  return new Set([...coverLots, ...Object.values(placed).flat()].map((lot) => lot.id));
}

/**
 * The sales whose lots the Coming up strips need read: the first `comingUp.max` coming-up sales,
 * only while the section shows, and none the page already reads (no sale is read twice).
 */
export function planComingUpStripReads(
  state: { sections: readonly string[]; comingUpSaleIds: readonly string[] },
  alreadyReadSaleIds: Iterable<string>,
): string[] {
  if (!state.sections.includes("comingUp")) return [];
  const read = new Set(alreadyReadSaleIds);
  return [...new Set(state.comingUpSaleIds.slice(0, HOME_SECTION_LIMITS.comingUp.max))].filter(
    (id) => !read.has(id),
  );
}
