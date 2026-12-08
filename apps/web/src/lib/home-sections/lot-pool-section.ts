import { type ArtistNames, homeLotCard } from "@/lib/home-sections/lot-card";
import type { HomeLink, HomeLotPool } from "@/lib/home-sections/types";
import type { SaleListRow } from "@/lib/sale-list-row";
import type { LotMediaTreatmentIndex } from "@auction/domain";
import type { Lot, Sale } from "@auction/types";
import { saleModeAllowsBidding } from "@auction/validators";

export type LotPoolKind = "bidNow" | "highlights";

/** The calendar's Live tab: every sale open for bidding. */
export const LIVE_LOTS_HREF = "/sales?tab=live";

type PoolCopy = {
  heading: string;
  subtitle: string;
  /** The link to more lots, or none. Given the count lazily: only the live section needs it. */
  seeAll: ((liveLotCount: () => number) => HomeLink) | null;
};

/** What each lots section says. One table, so the states cannot drift apart. */
const POOL_COPY: Record<LotPoolKind, PoolCopy> = {
  bidNow: {
    heading: "Bid now",
    subtitle: "From every sale open for bidding, closing soonest first",
    seeAll: (liveLotCount) => ({
      href: LIVE_LOTS_HREF,
      label: `All live lots (${liveLotCount()})`,
    }),
  },
  highlights: {
    heading: "Highlights from coming sales",
    subtitle: "From the next sales, opening soonest first",
    // The Coming up section below already links to the auction calendar.
    seeAll: null,
  },
};

/**
 * The list read tags `inRoomOnly` only when it is not scoped to a sale, and the home reads each
 * sale's lots by id. The sale itself says whether it takes web bids, so the tag is set from it:
 * a room sale's lots never show a Bid or a closing clock.
 */
function withRoomTag(lot: Lot, sale: Sale | null): Lot {
  return sale && !saleModeAllowsBidding(sale.deliveryMode) ? { ...lot, inRoomOnly: true } : lot;
}

/**
 * The lots section drawn from several sales, or `null` when the pool left no lots. Each card is
 * built with its own sale, so prices and close lines read as they do on that sale's page.
 */
export function buildLotPoolSection(input: {
  kind: LotPoolKind;
  lots: readonly Lot[];
  rows: readonly SaleListRow[];
  /** Every live sale, soonest close first: "All live lots" counts the lots of all of them. */
  liveSaleIds: readonly string[];
  artistNames: ArtistNames;
  now: Date;
  treatments: LotMediaTreatmentIndex;
}): HomeLotPool | null {
  if (input.lots.length === 0) return null;
  const saleOf = (lot: Lot) => input.rows.find((row) => row.sale.id === lot.saleId)?.sale ?? null;
  const cardOf = (lot: Lot) => {
    const sale = saleOf(lot);
    const card = homeLotCard(
      withRoomTag(lot, sale),
      sale,
      input.artistNames,
      input.now,
      input.treatments,
    );
    return sale ? { ...card, saleTitle: sale.title } : card;
  };
  const liveLotCount = () =>
    Math.max(
      input.lots.length,
      input.liveSaleIds.reduce(
        (total, id) => total + (input.rows.find((row) => row.sale.id === id)?.lotCount ?? 0),
        0,
      ),
    );
  const copy = POOL_COPY[input.kind];
  return {
    heading: copy.heading,
    subtitle: copy.subtitle,
    ...(copy.seeAll ? { seeAll: copy.seeAll(liveLotCount) } : {}),
    lots: input.lots.map(cardOf),
  };
}
