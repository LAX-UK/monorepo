import { atgDisplaySale } from "@/lib/catalog/atg-catalog-display";
import type { HangSale } from "@/lib/hang/home-hang";
import { deliveryLine } from "@/lib/home-sections/coming-up";
import { buildLotStrip } from "@/lib/home-sections/lot-strip";
import type { HomeCardImage, HomeLink, HomeLotStrip } from "@/lib/home-sections/types";
import { HOME_COVER_LINKS } from "@/lib/marketing-cover/home-cover-links";
import { formatSaleLotsLabel } from "@/lib/sale-list-row";
import { salePath } from "@/lib/seo/url";
import { type SaleCloseView, saleCloseView } from "@/lib/time/sale-close";
import { type HomeStateResult, liveCardSaleIds } from "@auction/domain";
import type { Lot } from "@auction/types";

/** A live sale needs this many photographed lots before its card shows a strip. */
export const LIVE_STRIP_MIN_LOTS = 3;

/** One live sale as a card of the "Live now" row. */
export type HomeLiveCard = {
  id: string;
  href: string;
  title: string;
  /** "Online · 12 lots", "In the room and online · 40 lots". */
  meta: string;
  /** The sale's cover; null when staff set none, and the card then stands on the plain surface. */
  image: HomeCardImage | null;
  /**
   * What the sale says about its close, by the one close-line rule. `null` when a sale run on ATG
   * has nothing to say.
   */
  close: SaleCloseView | null;
  /** The sale's open lots as linked tiles; `null` under three photographed lots. */
  strip: HomeLotStrip | null;
  /** Run on ATG: bidding and registration happen on LAX Auctions, so no register prompt. */
  external: boolean;
  registerHref: string;
};

export type LiveNowVM = {
  /** Up to three cards, soonest close first. */
  cards: HomeLiveCard[];
  /** The calendar's Live tab, offered only when more sales are live than have a card. */
  allLive: HomeLink | null;
};

const LIVE_SALES_HREF = "/sales?tab=live";

export type LiveNowPool = {
  /** Ids the cover and rails already placed: each lot appears once on the page. */
  claimed?: ReadonlySet<string>;
  /** Names a lot's department for the strip's per-department cap. */
  departmentOf?: (lot: Lot) => string;
};

/**
 * The "Live now" row for two or more live sales: a card per sale, soonest close first, at most
 * three, the sale on the cover included and not marked differently. With four or more live sales
 * the heading links to all of them. `null` when fewer than two cards can be drawn, so the page
 * keeps its single "In this sale" hang.
 */
export function buildLiveNow(
  state: Pick<HomeStateResult, "liveSaleIds">,
  loaded: readonly HangSale[],
  now: Date,
  pool: LiveNowPool = {},
): LiveNowVM | null {
  if (state.liveSaleIds.length < 2) return null;
  const byId = new Map(loaded.map((entry) => [entry.sale.id, entry]));
  const cards = liveCardSaleIds(state.liveSaleIds).flatMap((id): HomeLiveCard[] => {
    const entry = byId.get(id);
    if (!entry) return [];
    const sale = atgDisplaySale(entry.sale, now);
    const cover = sale.coverSlotAssets?.default;
    const typeLabel = deliveryLine(sale);
    return [
      {
        id: sale.id,
        href: salePath(sale),
        title: sale.title,
        meta:
          entry.lotCount > 0 ? `${typeLabel} · ${formatSaleLotsLabel(entry.lotCount)}` : typeLabel,
        image: cover ? { src: cover.src, alt: cover.alt, focal: cover.focal } : null,
        close: saleCloseView(sale, now),
        strip:
          entry.lotCount > 0
            ? buildLotStrip({
                sale,
                lots: entry.lots,
                lotCount: entry.lotCount,
                layout: "row",
                claimed: pool.claimed ?? new Set(),
                departmentOf: pool.departmentOf ?? ((lot) => lot.categoryId),
                minLots: LIVE_STRIP_MIN_LOTS,
                linkLots: true,
              })
            : null,
        external: sale.sellingPlatform === "atg",
        registerHref: HOME_COVER_LINKS.register,
      },
    ];
  });
  if (cards.length < 2) return null;
  const total = state.liveSaleIds.length;
  return {
    cards,
    allLive:
      total > cards.length ? { href: LIVE_SALES_HREF, label: `All live sales (${total})` } : null,
  };
}
