import { atgLotLine } from "@/lib/catalog/atg-lot-line";
import { formatLotEstimateRange } from "@/lib/lot-marketing-display";
import type { CatalogLinkParams } from "@/lib/marketing/catalog-links";
import { saleAllowsWebBidding } from "@/lib/sale-mode";
import { salePath } from "@/lib/seo/url";
import { artworkAlt } from "@auction/marketing-ui/artwork-alt";
import type { Lot, PublicLotView, Sale, WithSaleZone } from "@auction/types";
import { resolveLotHref, sortSaleLotsForNav } from "./shared";

export type LotRailCardVM = {
  id: string;
  href: string;
  imageUrl: string | null;
  /** What the picture shows, for the quick look that enlarges it. */
  imageAlt: string;
  lotNumber: number | null;
  title: string;
  /** The lot's artist, or `null` when it is not known. The consignor is never shown here. */
  artistName: string | null;
  estimateLine: string | null;
  /**
   * A lot run on ATG: where it is bid on or its ATG result. Such a card shows this line in place
   * of any price, and has no Bid, Watch or closing clock: those are on ATG.
   */
  atgLine?: { label: string; value: string; outbound?: true };
  /**
   * The lot's sale, so the browser can read its live state (CO-7). The card carries no bid state
   * (price, label, status, close, result): the rail is built from cached reads, and the browser
   * fills these from a no-store read of the same sale catalogue (`useLotRailLive`).
   */
  saleId: string | null;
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
  mode: "sale" | "seller";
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
    lotNumber: lot.lotNumber,
    title: lot.title,
    artistName,
    estimateLine: est ? formatLotEstimateRange(est, lot) : null,
    ...atgLineOf(lot),
    saleId: lot.saleId ?? null,
    sellerId: lot.sellerId ?? lot.sellerLegalEntityId ?? "",
    deliveryMode,
    ...(inRoomOnly ? { inRoomOnly: true as const } : {}),
    ...(timeZone ? { timeZone } : {}),
  };
}

const MIN_SALE_SIBLINGS = 1;

/** Prefers other lots from the same sale; falls back to the seller’s active list when the sale
 * is missing or has too few peers.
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
  sellerRelated: WithSaleZone<Lot>[],
  resolveArtistName: (l: Lot) => string | null,
  catalogLinkParams?: CatalogLinkParams,
): LotRelatedRailVM {
  const saleSiblings = (saleLots ?? []).filter((l) => l.id !== lot.id);
  const useSale =
    Boolean(parentSale) && lot.saleId != null && saleSiblings.length >= MIN_SALE_SIBLINGS;

  const source = useSale
    ? sortSaleLotsForNav(saleSiblings).slice(0, 4)
    : sellerRelated.filter((l) => l.id !== lot.id).slice(0, 4);

  if (source.length === 0) {
    return {
      mode: useSale ? "sale" : "seller",
      heading: "",
      viewAuctionHref: null,
      cards: [],
      premiumSale: null,
    };
  }

  return {
    mode: useSale ? "sale" : "seller",
    heading: useSale && parentSale ? `More from ${parentSale.title}` : "More from this seller",
    viewAuctionHref: useSale && parentSale ? salePath(parentSale) : null,
    premiumSale:
      useSale && parentSale?.buyerPremiumRate !== undefined
        ? {
            buyerPremiumRate: parentSale.buyerPremiumRate,
            buyerPremiumTiers: parentSale.buyerPremiumTiers ?? null,
          }
        : null,
    cards: source.map((l) =>
      lotToRailCard(l, resolveArtistName(l), catalogLinkParams, useSale ? parentSale : null),
    ),
  };
}
