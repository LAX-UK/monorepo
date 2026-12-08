import type { HangSale } from "@/lib/hang/home-hang";
import { HOME_SECTION_LIMITS } from "@/lib/home-sections/limits";
import { liveNowShows } from "@/lib/home-sections/live-now";
import type { HomeStateResult } from "@auction/domain";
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
  /**
   * The lots the rail takes, in order. A function is given the ids the hero and the hang took, so
   * a pool drawn from several sales leaves them out before it counts departments and rows.
   */
  railLots?: readonly Lot[] | ((claimed: ReadonlySet<string>) => readonly Lot[]);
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
 * then the notable results, which take the year's best of what is left.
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

export type PlacedLots = { hang: Lot[]; rail: Lot[]; notable: Lot[] };

/** The rail's candidates once the hero and the hang have taken theirs. */
function railCandidates({
  heroLots = [],
  hangLots = [],
  hangLimit = 0,
  railLots = [],
}: HomePageLotsInput): readonly Lot[] {
  if (typeof railLots !== "function") return railLots;
  const early = allocateHomeLots<Lot>([
    { key: "hero", candidates: heroLots, limit: heroLots.length },
    { key: "hang", candidates: hangLots, limit: hangLimit, min: HOME_HANG_MIN_WORKS },
  ]);
  return railLots(new Set(Object.values(early).flatMap((lots) => lots.map((lot) => lot.id))));
}

function place(input: HomePageLotsInput): PlacedLots {
  const {
    hangLots = [],
    hangLimit = 0,
    railLimit,
    railMin,
    notableLots = [],
    notableLimit = 0,
    notableMin = 1,
    heroLots = [],
  } = input;
  const slots = allocateHomeLots<Lot>([
    { key: "hero", candidates: heroLots, limit: heroLots.length },
    { key: "hang", candidates: hangLots, limit: hangLimit, min: HOME_HANG_MIN_WORKS },
    { key: "rail", candidates: railCandidates(input), limit: railLimit, min: railMin },
    { key: "notable", candidates: notableLots, limit: notableLimit, min: notableMin },
  ]);
  return {
    hang: slots.hang ?? [],
    rail: slots.rail ?? [],
    notable: slots.notable ?? [],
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

/**
 * The sales the lots section draws from, in the order it takes from them: live sales by soonest
 * close, or coming sales by soonest opening. Empty when the state has no lots section. Only the
 * first few are read (`lotPool.sales`): each is one more lot read, and eight lots need no more.
 */
export function lotPoolSaleIds(state: {
  sections: readonly string[];
  liveSaleIds: readonly string[];
  comingUpSaleIds: readonly string[];
}): string[] {
  const { sales } = HOME_SECTION_LIMITS.lotPool;
  if (state.sections.includes("bidNow")) return state.liveSaleIds.slice(0, sales);
  if (state.sections.includes("highlights")) return state.comingUpSaleIds.slice(0, sales);
  return [];
}

/**
 * Whether the page draws the hang under the cover. Not with a row of live cards, and not while a
 * sale is only coming up: that page leads with its lots section, drawn from every sale. A hang
 * that is not drawn holds no lots back from the page.
 */
export function hangIsDrawn(
  state: Pick<HomeStateResult, "state" | "liveSaleIds">,
  loaded: readonly HangSale[],
): boolean {
  return state.state !== "upcoming" && !liveNowShows(state, loaded);
}
