import { isAtgRunLot } from "@/lib/catalog/is-atg-run-lot";
import { hangLabelModel } from "@/lib/hang/hang-label";
import type { HomeLotCard } from "@/lib/home-sections/types";
import { lotCardLineModel } from "@/lib/lot-card/lot-card-line";
import { lotEstimateLine } from "@/lib/lot-marketing-display";
import { lotOutcome } from "@/lib/lot/lot-outcome";
import { lotPath } from "@/lib/seo/url";
import { type LotMediaTreatmentIndex, lotMediaTreatment } from "@auction/domain";
import type { Lot, Sale } from "@auction/types";

/** An ended lot's result for the card, read through the shared outcome helper. */
function homeLotResult(lot: Lot): Pick<HomeLotCard, "hasWinner" | "resultPending"> {
  if (lot.status !== "ended") return {};
  const outcome = lotOutcome(lot);
  if (outcome === "pending") return { resultPending: true };
  if (outcome === "sold") return { hasWinner: true };
  if (outcome === "unsold") return { hasWinner: false };
  return {};
}

export type ArtistNames = Readonly<Record<string, string>>;

/**
 * A lot as a home card. The price and clock are the shared card line, so a lot reads the same
 * here as on its sale page and its own page.
 */
export function homeLotCard(
  lot: Lot,
  sale: Pick<Sale, "buyerPremiumRate" | "buyerPremiumTiers"> | null,
  artistNames: ArtistNames,
  now: Date,
  treatments: LotMediaTreatmentIndex = {},
): HomeLotCard {
  const label = hangLabelModel(lot, { sale, now });
  return {
    id: lot.id,
    href: lotPath(lot),
    title: lot.title,
    artistName: (lot.artistId ? artistNames[lot.artistId] : undefined) ?? null,
    imageUrl: lot.images[0] ?? null,
    displayStyle: lotMediaTreatment(lot, treatments).style,
    // A lot run on ATG has no LAX watch: its bids, clock and alerts are on LAX Auctions.
    watchable: !isAtgRunLot(lot) && (lot.status === "active" || lot.status === "scheduled"),
    status: lot.status,
    ...(lot.atgSaleState ? { atgSaleState: lot.atgSaleState } : {}),
    ...homeLotResult(lot),
    ...(lot.inRoomOnly ? { inRoomOnly: true as const } : {}),
    lotLabel: label.eyebrow,
    estimate: lotEstimateLine(lot),
    line: lotCardLineModel(lot, now, { premiumSale: sale }),
  };
}
