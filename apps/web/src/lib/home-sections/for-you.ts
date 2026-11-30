import type { HomeLotCard } from "@/lib/home-sections/types";

/** Lots in the row. A buyer's interest needs this many to be shown (spec H11). */
export const FOR_YOU_LOT_COUNT = 4;

export type ForYouInterest = { categoryId: string; department: string };

export type ForYouRow = { department: string; lots: HomeLotCard[] };

/**
 * The first interest, in the order the buyer chose them, that has enough lots. `lotsFor` is
 * called lazily, one interest at a time, so a first match costs one read. `null` when none
 * qualifies: the row is then not drawn, and the page is the visitor's.
 */
export async function pickForYouRow<Lot>(
  interests: readonly ForYouInterest[],
  lotsFor: (interest: ForYouInterest) => Promise<readonly Lot[]>,
  toCard: (lot: Lot) => HomeLotCard,
): Promise<ForYouRow | null> {
  for (const interest of interests) {
    const lots = await lotsFor(interest);
    if (lots.length >= FOR_YOU_LOT_COUNT) {
      return {
        department: interest.department,
        lots: lots.slice(0, FOR_YOU_LOT_COUNT).map(toCard),
      };
    }
  }
  return null;
}
