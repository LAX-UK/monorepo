import type { LotRailCardVM } from "@/components/sections/artwork/artwork-view-models";
import type { SaleLotCardVM } from "@/components/sections/saleroom/view-models";
import { isAtgRunLot } from "@/lib/catalog/is-atg-run-lot";
import type { HomeLotCard } from "@/lib/home-sections/types";
import { lotEstimateLine } from "@/lib/lot-marketing-display";
import { lotPriceDisplay } from "@/lib/lot-price-display";
import { lotOutcomeFields } from "@/lib/lot/lot-outcome";
import type { CatalogLinkParams } from "@/lib/marketing/catalog-links";
import { lotCatalogHref } from "@/lib/marketing/catalog-links";
import type { LiveCardFields } from "@/lib/marketing/saleroom/card-live-state";
import { lotChargeCurrency } from "@/lib/money/currency";
import type { CatalogLotVM, WithSaleZone } from "@auction/types";
import { normalizeAuctionTime } from "@auction/validators";
import type { LotQuickLookVM } from "./types";

/**
 * The rail card's quick look. Bid state comes from the live read; until it lands the lot's status
 * is not known, so the quick look is `pending` and states none. Whether the lot takes a web bid is
 * the card's own: a seller rail mixes lots from sales with different modes.
 */
export function lotQuickLookFromRailCard(
  card: LotRailCardVM,
  live?: LiveCardFields | null,
): LotQuickLookVM {
  const endTime = normalizeAuctionTime(live?.endTime);
  const external = Boolean(card.atgLine);
  return {
    id: card.id,
    href: card.href,
    title: card.title,
    subtitle: card.artistName ?? "",
    imageUrl: card.imageUrl,
    imageAlt: card.title,
    status: external ? "ended" : (live?.status ?? "scheduled"),
    ...(!external && !live ? { pending: true as const } : {}),
    ...(endTime && !external ? { endTime } : {}),
    ...(card.timeZone ? { timeZone: card.timeZone } : {}),
    ...(!external && live?.status === "ended" ? lotOutcomeFields(live) : {}),
    lotLabel: card.lotNumber != null ? `Lot ${card.lotNumber}` : null,
    ...(card.atgLine
      ? {
          currentBidLabel: card.atgLine.label,
          currentBidValue: card.atgLine.value,
          external: true as const,
        }
      : live
        ? { currentBidLabel: live.currentBidLabel, currentBidValue: live.currentBidValue }
        : {}),
    ...(card.estimateLine ? { estimateLabel: "Estimate", estimateValue: card.estimateLine } : {}),
    ...(card.inRoomOnly ? { inRoom: true as const } : {}),
  };
}

function lotEstimateRange(lot: CatalogLotVM): { low: string; high: string } | null {
  const estimate = lot.marketingDetails?.estimate;
  return estimate?.low && estimate.high ? { low: estimate.low, high: estimate.high } : null;
}

export function lotQuickLookFromLot(
  lot: WithSaleZone<CatalogLotVM>,
  catalogLinkParams?: CatalogLinkParams,
): LotQuickLookVM {
  const price = lotPriceDisplay(lot);
  const est = lotEstimateLine(lot);
  const subtitle = lot.medium?.trim() || "Contemporary";
  return {
    id: lot.id,
    href: lotCatalogHref(lot, catalogLinkParams),
    title: lot.title,
    subtitle,
    imageUrl: lot.images[0] ?? null,
    imageAlt: lot.title,
    status: lot.status,
    ...(lot.startTime ? { startTime: lot.startTime } : {}),
    ...(lot.endTime ? { endTime: lot.endTime } : {}),
    ...(lot.timeZone ? { timeZone: lot.timeZone } : {}),
    medium: lot.medium,
    images: lot.images,
    ...(lot.status === "ended" ? lotOutcomeFields(lot) : {}),
    price: {
      starting: lot.startingPrice,
      current: lot.currentPrice,
      estimate: lotEstimateRange(lot),
      bidCount: null,
      nextBid: null,
      chargeCurrency: lotChargeCurrency(lot),
      ...(lot.marketingDetails?.estimate?.currency
        ? { estimateCurrency: lot.marketingDetails.estimate.currency }
        : {}),
    },
    ...(est
      ? { estimateLabel: "Estimate", estimateValue: est }
      : { estimateLabel: price.label, estimateValue: price.value }),
    ...(lot.status === "active"
      ? { currentBidLabel: price.label, currentBidValue: price.value }
      : {}),
    ...(lot.inRoomOnly ? { inRoom: true as const } : {}),
    ...(isAtgRunLot(lot) ? { external: true as const } : {}),
  };
}

/** A home rail card's quick look: what the card itself knows (the lot page has the rest). */
export function lotQuickLookFromHomeLot(card: HomeLotCard): LotQuickLookVM {
  return {
    id: card.id,
    href: card.href,
    title: card.title,
    subtitle: card.artistName ?? "",
    imageUrl: card.imageUrl,
    imageAlt: card.title,
    status: card.status,
    ...(card.timeZone ? { timeZone: card.timeZone } : {}),
    lotLabel: card.lotLabel,
    ...(card.hasWinner !== undefined ? { hasWinner: card.hasWinner } : {}),
    ...(card.resultPending ? { resultPending: true as const } : {}),
    ...(card.estimate ? { estimateLabel: "Estimate", estimateValue: card.estimate } : {}),
    ...(card.inRoomOnly ? { inRoom: true as const } : {}),
    ...(card.line.external ? { external: true as const } : {}),
  };
}

/**
 * A sale page card's quick look. A card drawn from the cached page carries placeholder bid state
 * (`pending`, status "scheduled") until the live read fills it, so its quick look is `pending` too
 * and states no status, price or action until a real status arrives.
 */
export function lotQuickLookFromSaleLotCard(lot: SaleLotCardVM): LotQuickLookVM {
  const pending = lot.pending === true;
  return {
    id: lot.id,
    href: lot.href,
    title: lot.title,
    subtitle: lot.artistOrMedium ?? "",
    imageUrl: lot.imageUrl,
    imageAlt: lot.imageAlt,
    status: lot.status,
    ...(pending ? { pending: true as const } : {}),
    ...(lot.startTime ? { startTime: lot.startTime } : {}),
    ...(lot.endTime && !pending ? { endTime: lot.endTime } : {}),
    ...(lot.timeZone ? { timeZone: lot.timeZone } : {}),
    lotLabel: lot.lotLabel,
    ...(lot.status === "ended" && !pending ? lotOutcomeFields(lot) : {}),
    estimateLabel: "Estimate",
    ...(lot.estimateValue ? { estimateValue: lot.estimateValue } : {}),
    ...(pending
      ? {}
      : { currentBidLabel: lot.currentBidLabel, currentBidValue: lot.currentBidValue }),
    ...(lot.cardLine.external ? { external: true as const } : {}),
  };
}

export function lotQuickLookRailDeck(
  cards: LotRailCardVM[],
  live?: ReadonlyMap<string, LiveCardFields> | null,
): LotQuickLookVM[] {
  return cards.map((card) => lotQuickLookFromRailCard(card, live?.get(card.id)));
}
