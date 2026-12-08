import { atgBidHref } from "@/lib/catalog/atg-bid-link";
import { atgDisplaySale } from "@/lib/catalog/atg-catalog-display";
import type { HangSale } from "@/lib/hang/home-hang";
import { deliveryLine } from "@/lib/home-sections/coming-up";
import type { LiveCardBidding } from "@/lib/home-sections/live-card-action";
import { buildLotStrip } from "@/lib/home-sections/lot-strip";
import type { HomeCardImage, HomeLink, HomeLotStrip } from "@/lib/home-sections/types";
import { formatSaleLotsLabel } from "@/lib/sale-list-row";
import { salePath } from "@/lib/seo/url";
import { type SaleCloseView, saleCloseView } from "@/lib/time/sale-close";
import { type HomeStateResult, liveCardSaleIds } from "@auction/domain";
import type { Lot, Sale } from "@auction/types";

/** One live sale as a card of the "Live now" row. */
export type HomeLiveCard = {
  id: string;
  href: string;
  title: string;
  /** "Online · 12 lots", "Online and in the room · 40 lots". */
  meta: string;
  /** The sale's cover; null when staff set none, and the card then stands on the plain surface. */
  image: HomeCardImage | null;
  /**
   * What the sale says about its close, by the one close-line rule. `null` when a sale run on ATG
   * has nothing to say.
   */
  close: SaleCloseView | null;
  /** The sale's open lots as linked tiles; `null` under four photographed lots. */
  strip: HomeLotStrip | null;
  /** How the sale takes bids: what the card's second action can be. */
  bidding: LiveCardBidding;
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

/** Where a live sale takes its bids: LAX Auctions, the room alone, or the sale page's registration. */
function biddingOf(sale: Sale): LiveCardBidding {
  if (sale.sellingPlatform === "atg") return { kind: "atg", href: atgBidHref(sale) };
  if (sale.deliveryMode === "onsite") return { kind: "in-room" };
  return { kind: "web", registerHref: `${salePath(sale)}#register-to-bid` };
}

/**
 * The live sales that get a card in the "Live now" row: at most three, soonest close first, only
 * those that loaded. A sale that did not load has no card and takes no place in the cap.
 */
function liveCardIds(
  state: Pick<HomeStateResult, "liveSaleIds">,
  loaded: readonly HangSale[],
): string[] {
  if (state.liveSaleIds.length < 2) return [];
  const loadedIds = new Set(loaded.map((entry) => entry.sale.id));
  return liveCardSaleIds(state.liveSaleIds.filter((id) => loadedIds.has(id)));
}

/**
 * Whether the page draws the "Live now" row. When it does, the "In this sale" hang is not drawn, so
 * the hang must not hold lots back from the rest of the page.
 */
export function liveNowShows(
  state: Pick<HomeStateResult, "liveSaleIds">,
  loaded: readonly HangSale[],
): boolean {
  return liveCardIds(state, loaded).length >= 2;
}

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
  if (!liveNowShows(state, loaded)) return null;
  const byId = new Map(loaded.map((entry) => [entry.sale.id, entry]));
  const cardIds = liveCardIds(state, loaded);
  const cards = cardIds.flatMap((id): HomeLiveCard[] => {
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
                linkLots: true,
              })
            : null,
        bidding: biddingOf(sale),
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
