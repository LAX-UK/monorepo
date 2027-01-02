import { atgLotLine } from "@/lib/catalog/atg-lot-line";
import { atgLotWatchClosed } from "@/lib/catalog/atg-lot-result";
import { formatLotEstimateRange } from "@/lib/lot-marketing-display";
import type { CatalogLinkParams } from "@/lib/marketing/catalog-links";
import { type MediaPreview, lotImagePreview } from "@/lib/media/lot-image-preview";
import { saleAllowsWebBidding } from "@/lib/sale-mode";
import { salePath } from "@/lib/seo/url";
import { artworkAlt } from "@auction/marketing-ui/artwork-alt";
import type { Lot, PublicLotView, Sale, WithSaleZone } from "@auction/types";
import type { ReactNode } from "react";
import { resolveLotHref, sortSaleLotsForNav } from "./shared";

export type LotRailCardVM = {
  id: string;
  href: string;
  imageUrl: string | null;
  /** What the picture shows, for the quick look that enlarges it. */
  imageAlt: string;
  /** The stored preview and main colour of the lot's first picture; absent when it has neither. */
  preview?: MediaPreview;
  lotNumber: number | null;
  title: string;
  /** The lot's artist, or `null` when it is not known. The consignor is never shown here. */
  artistName: string | null;
  estimateLine: string | null;
  /**
   * A lot run on ATG: where it is bid on or its ATG result. Such a card shows this line in place
   * of any price, and has no Bid or closing clock: those are on ATG.
   */
  atgLine?: { label: string; value: string; outbound?: true };
  /** Set on a lot run on ATG once bidding on it has closed: no Watch, here or in its quick look. */
  closed?: "ended";
  /**
   * The lot's sale, so the browser can read its live state (CO-7). The card carries no bid state
   * (price, label, status, close, result): the rail is built from cached reads, and the browser
   * fills these from a no-store read of the same sale catalogue (`useLotRailLive`).
   */
  saleId: string | null;
  /** The lot's sale by name, on a seller rail only: its lots come from different sales. */
  saleTitle?: string;
  /** `saleTitle` as a card line, built on the server (`withRailServerNodes`); the rail only places it. */
  saleName?: ReactNode;
  sellerId: string;
  deliveryMode?: Sale["deliveryMode"] | null;
  /**
   * The lot takes no web bid: it is in-room only itself, or its sale is. Set per card, since a
   * seller rail mixes lots from other sales with their own modes.
   */
  inRoomOnly?: true;
  /** The zone of the lot's sale, which its times are quoted in; absent when not known. */
  timeZone?: string;
};

export type LotRelatedRailVM = {
  /**
   * Whose lots these are: the lot's own sale, the same seller (never named), or, when neither has
   * another lot to show, the open lots closing soonest.
   */
  mode: "sale" | "seller" | "ending";
  heading: string;
  viewAuctionHref: string | null;
  cards: LotRailCardVM[];
  /** The sale's premium, so a sold lot reads the buyer's price in the live fill. */
  premiumSale: Pick<Sale, "buyerPremiumRate" | "buyerPremiumTiers"> | null;
};

function atgLineOf(
  lot: Lot,
): { atgLine: { label: string; value: string; outbound?: true } } | Record<string, never> {
  const line = atgLotLine(lot);
  return line ? { atgLine: line } : {};
}

function withPreview(lot: Pick<Lot, "imageAssets">): { preview?: MediaPreview } {
  const preview = lotImagePreview(lot);
  return preview.blurDataURL || preview.plate ? { preview } : {};
}

function lotToRailCard(
  lot: WithSaleZone<Lot>,
  artistName: string | null,
  catalogLinkParams?: CatalogLinkParams,
  sale?: { deliveryMode?: Sale["deliveryMode"] | null; timeZone?: string } | null,
): LotRailCardVM {
  const deliveryMode = sale?.deliveryMode ?? null;
  const timeZone = lot.timeZone ?? sale?.timeZone;
  const est = lot.marketingDetails.estimate;
  const inRoomOnly =
    lot.inRoomOnly === true || (deliveryMode != null && !saleAllowsWebBidding(deliveryMode));
  return {
    id: lot.id,
    href: resolveLotHref(lot, catalogLinkParams),
    imageUrl: lot.images[0] ?? null,
    imageAlt: artworkAlt({ title: lot.title, artist: artistName, medium: lot.medium }),
    ...withPreview(lot),
    lotNumber: lot.lotNumber,
    title: lot.title,
    artistName,
    estimateLine: est ? formatLotEstimateRange(est, lot) : null,
    ...atgLineOf(lot),
    ...(atgLotWatchClosed(lot) ? { closed: "ended" as const } : {}),
    saleId: lot.saleId ?? null,
    sellerId: lot.sellerId ?? lot.sellerLegalEntityId ?? "",
    deliveryMode,
    ...(inRoomOnly ? { inRoomOnly: true as const } : {}),
    ...(timeZone ? { timeZone } : {}),
  };
}

const MIN_SALE_SIBLINGS = 1;
const SALE_RAIL_CARDS = 4;
/** The most cards of a seller or ending-soon rail; the API caps the seller read at the same. */
const OTHER_RAIL_CARDS = 8;

/**
 * Whether the lot's sale has another lot to show; when it has, the page needs neither the seller's
 * lots nor the ending-soon lots, and the server does not read them.
 */
export function saleHasRailSiblings(
  lot: Pick<Lot, "id" | "saleId">,
  saleLots: readonly Pick<Lot, "id">[] | null,
): boolean {
  return (
    lot.saleId != null &&
    (saleLots ?? []).filter((l) => l.id !== lot.id).length >= MIN_SALE_SIBLINGS
  );
}

/**
 * Prefers other lots from the same sale; then the seller's other lots (the page never names the
 * seller); then, so the page does not end on nothing, the open lots closing soonest.
 */
export function mapSiblingsToRailVM(
  lot: Lot | PublicLotView,
  parentSale: {
    id: string;
    title: string;
    deliveryMode?: Sale["deliveryMode"] | null;
    timeZone?: string;
    buyerPremiumRate?: Sale["buyerPremiumRate"];
    buyerPremiumTiers?: Sale["buyerPremiumTiers"];
  } | null,
  saleLots: WithSaleZone<Lot>[] | null,
  sellerRelated: (WithSaleZone<Lot> & { saleTitle?: string })[],
  resolveArtistName: (l: Lot) => string | null,
  catalogLinkParams?: CatalogLinkParams,
  endingSoon: WithSaleZone<Lot>[] = [],
): LotRelatedRailVM {
  const saleSiblings = (saleLots ?? []).filter((l) => l.id !== lot.id);
  const useSale =
    Boolean(parentSale) && lot.saleId != null && saleSiblings.length >= MIN_SALE_SIBLINGS;

  const sellerSiblings = sellerRelated.filter((l) => l.id !== lot.id);
  if (!useSale && sellerSiblings.length === 0) {
    const soonest = endingSoon.filter((l) => l.id !== lot.id).slice(0, OTHER_RAIL_CARDS);
    if (soonest.length === 0) {
      return { mode: "seller", heading: "", viewAuctionHref: null, cards: [], premiumSale: null };
    }
    return {
      mode: "ending",
      heading: "Ending soon",
      viewAuctionHref: null,
      premiumSale: null,
      cards: soonest.map((l) => lotToRailCard(l, resolveArtistName(l), catalogLinkParams)),
    };
  }

  if (useSale && parentSale) {
    return {
      mode: "sale",
      heading: `More from ${parentSale.title}`,
      viewAuctionHref: salePath(parentSale),
      premiumSale:
        parentSale.buyerPremiumRate !== undefined
          ? {
              buyerPremiumRate: parentSale.buyerPremiumRate,
              buyerPremiumTiers: parentSale.buyerPremiumTiers ?? null,
            }
          : null,
      cards: sortSaleLotsForNav(saleSiblings)
        .slice(0, SALE_RAIL_CARDS)
        .map((l) => lotToRailCard(l, resolveArtistName(l), catalogLinkParams, parentSale)),
    };
  }

  return {
    mode: "seller",
    heading: "More from this seller",
    viewAuctionHref: null,
    premiumSale: null,
    // The seller's lots are in different sales, so each card names its own.
    cards: sellerSiblings.slice(0, OTHER_RAIL_CARDS).map((l) => ({
      ...lotToRailCard(l, resolveArtistName(l), catalogLinkParams),
      ...(l.saleTitle ? { saleTitle: l.saleTitle } : {}),
    })),
  };
}
