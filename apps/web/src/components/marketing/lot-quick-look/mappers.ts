import type { LotRailCardVM } from "@/components/sections/artwork/artwork-view-models";
import type { LotCardVM } from "@/components/sections/home/home-view-models";
import type { SaleLotCardVM } from "@/components/sections/saleroom/view-models";
import { isAtgRunLot } from "@/lib/catalog/is-atg-run-lot";
import type { HomeLotCard } from "@/lib/home-sections/types";
import { lotEstimateLine } from "@/lib/lot-marketing-display";
import { lotPriceDisplay } from "@/lib/lot-price-display";
import type { CatalogLinkParams } from "@/lib/marketing/catalog-links";
import { lotCatalogHref } from "@/lib/marketing/catalog-links";
import type { LiveCardFields } from "@/lib/marketing/saleroom/card-live-state";
import type { CatalogLotVM, WithSaleZone } from "@auction/types";
import { normalizeAuctionTime } from "@auction/validators";
import { quickLookOutcome } from "./quick-look-outcome";
import type { LotQuickLookVM } from "./types";

export function lotQuickLookFromLotCardVM(item: LotCardVM): LotQuickLookVM {
  const rows = item.endingSoonPriceRows;
  const base: LotQuickLookVM = {
    id: item.id,
    href: item.href,
    title: item.title,
    subtitle: item.artistName,
    imageUrl: item.imageUrl,
    imageAlt: item.imageAlt,
    status: item.status,
    ...(item.startTime ? { startTime: item.startTime } : {}),
    ...(item.endTime ? { endTime: item.endTime } : {}),
    lotLabel: item.lotLabel,
    ...(item.status === "ended" ? quickLookOutcome({ winnerId: item.winnerId }) : {}),
  };
  if (rows) {
    return {
      ...base,
      estimateLabel: rows.estimate.label,
      estimateValue: rows.estimate.value,
      currentBidLabel: rows.current.label,
      currentBidValue: rows.current.value,
    };
  }
  return {
    ...base,
    estimateLabel: item.priceLabel,
    estimateValue: item.priceFormatted,
  };
}

/** The rail card's quick look. Bid state comes from the live read; until it lands there is none. */
export function lotQuickLookFromRailCard(
  card: LotRailCardVM,
  live?: LiveCardFields | null,
  inRoom = false,
): LotQuickLookVM {
  const endTime = normalizeAuctionTime(live?.endTime);
  return {
    id: card.id,
    href: card.href,
    title: card.title,
    subtitle: card.artistName ?? "",
    imageUrl: card.imageUrl,
    imageAlt: card.title,
    status: card.atgLine ? "ended" : (live?.status ?? "scheduled"),
    ...(endTime && !card.atgLine ? { endTime } : {}),
    ...(!card.atgLine && live?.status === "ended" ? quickLookOutcome(live) : {}),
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
    ...(inRoom ? { inRoom: true as const } : {}),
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
    ...(lot.status === "ended" ? quickLookOutcome(lot) : {}),
    price: {
      starting: lot.startingPrice,
      current: lot.currentPrice,
      estimate: lotEstimateRange(lot),
      bidCount: null,
      nextBid: null,
      ...(lot.marketingDetails?.estimate?.currency
        ? { currency: lot.marketingDetails.estimate.currency }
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
    lotLabel: card.lotLabel,
    ...(card.hasWinner !== undefined ? { hasWinner: card.hasWinner } : {}),
    ...(card.resultPending ? { resultPending: true as const } : {}),
    ...(card.estimate ? { estimateLabel: "Estimate", estimateValue: card.estimate } : {}),
    ...(card.inRoomOnly ? { inRoom: true as const } : {}),
    ...(card.line.external ? { external: true as const } : {}),
  };
}

export function lotQuickLookFromSaleLotCard(lot: SaleLotCardVM): LotQuickLookVM {
  return {
    id: lot.id,
    href: lot.href,
    title: lot.title,
    subtitle: lot.artistOrMedium ?? "",
    imageUrl: lot.imageUrl,
    imageAlt: lot.imageAlt,
    status: lot.status,
    ...(lot.startTime ? { startTime: lot.startTime } : {}),
    ...(lot.endTime ? { endTime: lot.endTime } : {}),
    lotLabel: lot.lotLabel,
    ...(lot.status === "ended" ? quickLookOutcome(lot) : {}),
    estimateLabel: "Estimate",
    ...(lot.estimateValue ? { estimateValue: lot.estimateValue } : {}),
    currentBidLabel: lot.currentBidLabel,
    currentBidValue: lot.currentBidValue,
    ...(lot.cardLine.external ? { external: true as const } : {}),
  };
}

export function lotQuickLookRailDeck(
  cards: LotRailCardVM[],
  live?: ReadonlyMap<string, LiveCardFields> | null,
  inRoom = false,
): LotQuickLookVM[] {
  return cards.map((card) => lotQuickLookFromRailCard(card, live?.get(card.id), inRoom));
}
