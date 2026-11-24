import { HOME_SECTION_LIMITS } from "@/lib/home-sections/limits";
import { type ArtistNames, homeLotCard } from "@/lib/home-sections/lot-card";
import { hammer } from "@/lib/home-sections/lot-order";
import type { HomeLotRail } from "@/lib/home-sections/types";
import { RECENT_RESULTS_HREF } from "@/lib/marketing/recent-results-link";
import type { LotMediaTreatmentIndex } from "@auction/domain";
import type { Lot, Sale } from "@auction/types";

const { min } = HOME_SECTION_LIMITS.notableResults;

/**
 * The year's highest prices as one row of four lots, or two rows of four. `null` with fewer than
 * four: the section is removed, never shown thin. The lot pool has chosen the lots and rounded
 * them to whole rows, so nothing repeats; only their order is the section's own.
 */
export function buildNotableResults(input: {
  /** Sold lots to show, chosen and placed by the page's lot pool. */
  lots: readonly Lot[];
  saleOf: (lot: Lot) => Pick<Sale, "buyerPremiumRate" | "buyerPremiumTiers"> | null;
  artistNames: ArtistNames;
  now: Date;
  treatments?: LotMediaTreatmentIndex;
}): HomeLotRail | null {
  if (input.lots.length < min) return null;
  return {
    heading: "Notable results",
    subtitle: "The highest prices at LAX Bid in the last 12 months",
    seeAll: { href: RECENT_RESULTS_HREF, label: "All results" },
    // The pool takes lots within a department's share first; the card order is by price.
    lots: [...input.lots]
      .sort((a, b) => hammer(b) - hammer(a))
      .map((lot) =>
        homeLotCard(lot, input.saleOf(lot), input.artistNames, input.now, input.treatments),
      ),
  };
}
