import { isAtgRunLot } from "@/lib/catalog/is-atg-run-lot";
import { hangLabelModel } from "@/lib/hang/hang-label";
import { homeInRoomLine } from "@/lib/home-sections/in-room-line";
import type { HomeLotCard } from "@/lib/home-sections/types";
import { lotCardLineModel } from "@/lib/lot-card/lot-card-line";
import { lotEstimateLine } from "@/lib/lot-marketing-display";
import { lotOutcomeFields } from "@/lib/lot/lot-outcome";
import { lotImagePreview } from "@/lib/media/lot-image-preview";
import { lotPath } from "@/lib/seo/url";
import { LONDON_TIME_ZONE } from "@auction/datetime";
import { type LotMediaTreatmentIndex, lotMediaTreatment } from "@auction/domain";
import { artworkAlt } from "@auction/marketing-ui/artwork-alt";
import type { Lot, Sale, WithSaleZone } from "@auction/types";

export type ArtistNames = Readonly<Record<string, string>>;

/**
 * A lot as a home card. The price and clock are the shared card line, so a lot reads the same
 * here as on its sale page and its own page.
 */
export function homeLotCard(
  lot: WithSaleZone<Lot>,
  sale: Pick<Sale, "buyerPremiumRate" | "buyerPremiumTiers" | "inRoomNow"> | null,
  artistNames: ArtistNames,
  now: Date,
  treatments: LotMediaTreatmentIndex = {},
): HomeLotCard {
  const timeZone = lot.timeZone ?? LONDON_TIME_ZONE;
  const label = hangLabelModel(lot, { sale, timeZone, now });
  const line = lotCardLineModel(lot, now, { premiumSale: sale });
  // An open in-room lot has no clock. An ended one shows its result and an ATG one its ATG line.
  const roomLot = lot.inRoomOnly === true && lot.status !== "ended" && !isAtgRunLot(lot);
  const artistName = (lot.artistId ? artistNames[lot.artistId] : undefined) ?? null;
  return {
    id: lot.id,
    href: lotPath(lot),
    title: lot.title,
    artistName,
    imageAlt: artworkAlt({ title: lot.title, artist: artistName, medium: lot.medium }),
    image: { src: lot.images[0] ?? null, ...lotImagePreview(lot) },
    displayStyle: lotMediaTreatment(lot, treatments).style,
    // A lot run on ATG has no LAX watch: its bids, clock and alerts are on ATG.
    watchable: !isAtgRunLot(lot) && (lot.status === "active" || lot.status === "scheduled"),
    status: lot.status,
    ...(lot.atgSaleState ? { atgSaleState: lot.atgSaleState } : {}),
    // An ended lot's result, read through the shared outcome helper.
    ...(lot.status === "ended" ? lotOutcomeFields(lot) : {}),
    // A room sale takes no web bid, so its card has no clock: it says where the lot is sold.
    ...(lot.inRoomOnly ? { inRoomOnly: true as const } : {}),
    ...(roomLot
      ? {
          inRoomLine: homeInRoomLine({
            inRoomNow: sale?.inRoomNow === true,
            startsAt: line.startsAt,
            now,
            timeZone,
          }),
        }
      : {}),
    ...(lot.timeZone ? { timeZone: lot.timeZone } : {}),
    lotLabel: label.eyebrow,
    estimate: lotEstimateLine(lot),
    line: roomLot ? { ...line, time: "none", startsAt: null, endsAt: null } : line,
  };
}
