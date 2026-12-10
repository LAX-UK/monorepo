import { atgBidHref } from "@/lib/catalog/atg-bid-link";
import { atgDisplaySale, atgSalePill } from "@/lib/catalog/atg-catalog-display";
import { ATG_BID_LABEL, type AtgSalePill } from "@/lib/catalog/atg-public-copy";
import type { HangSale } from "@/lib/hang/home-hang";
import { deliveryLine } from "@/lib/home-sections/coming-up";
import { homeInRoomLine } from "@/lib/home-sections/in-room-line";
import { HOME_SECTION_LIMITS } from "@/lib/home-sections/limits";
import type { LiveCardBidding } from "@/lib/home-sections/live-card-action";
import { type SalePicture, pickSalePicture, saleRowCover } from "@/lib/home-sections/sale-picture";
import type { HomeLink } from "@/lib/home-sections/types";
import { formatSaleLotsLabel } from "@/lib/sale-list-row";
import { salePath } from "@/lib/seo/url";
import { type SaleCloseView, saleCloseView } from "@/lib/time/sale-close";
import { LONDON_TIME_ZONE } from "@auction/datetime";
import type { HomeStateResult } from "@auction/domain";
import type { Sale } from "@auction/types";

/** One live sale as a compact row of the "Also live" section. */
export type AlsoLiveRow = {
  id: string;
  href: string;
  title: string;
  /** "Online · 12 lots", "In the room and online · 40 lots". */
  meta: string;
  /** The sale's cover, else its lead lot, else none (the row then draws the placeholder). */
  picture: SalePicture;
  /**
   * What the sale says about its close, by the one close-line rule. `null` when a sale run on ATG
   * has nothing to say.
   */
  close: SaleCloseView | null;
  /**
   * What a sale held in the room alone says in place of a clock ("In the room now", "In the room ·
   * Sat 12 Dec"), by the same rule as its lot cards. Then `close` is `null`.
   */
  roomLine: string | null;
  /** How the sale takes bids: what the row's second action can be. */
  bidding: LiveCardBidding;
  /** A sale run on ATG says where it stands in its own pill ("Live on ATG", "Closing now"); else null. */
  pill: AtgSalePill | null;
};

export type AlsoLiveVM = {
  /** Up to two rows, soonest close first; the sales on the cover are not among them. */
  rows: AlsoLiveRow[];
  /** The calendar's Live tab, offered only when more sales are live than the page shows. */
  allLive: HomeLink | null;
};

type LiveState = Pick<HomeStateResult, "liveSaleIds">;

const LIVE_SALES_HREF = "/sales?tab=live";

/** Where a live sale takes its bids: ATG, the room alone, or the sale page's registration. */
function biddingOf(sale: Sale): LiveCardBidding {
  if (sale.sellingPlatform === "atg") {
    return { kind: "atg", href: atgBidHref(sale), label: ATG_BID_LABEL };
  }
  if (sale.deliveryMode === "onsite") return { kind: "in-room" };
  return { kind: "web", registerHref: `${salePath(sale)}#register-to-bid` };
}

/** The live sales that loaded and are not on the cover, soonest close first (the state's order). */
function otherLiveSaleIds(
  state: LiveState,
  loaded: readonly HangSale[],
  coverSaleIds: readonly string[],
): string[] {
  const loadedIds = new Set(loaded.map((entry) => entry.sale.id));
  const onCover = new Set(coverSaleIds);
  return state.liveSaleIds.filter((id) => loadedIds.has(id) && !onCover.has(id));
}

/**
 * Whether the page draws "Also live". When it does, the "In this sale" hang is not drawn, so the
 * hang must not hold lots back from the rest of the page.
 */
export function alsoLiveShows(
  state: LiveState,
  loaded: readonly HangSale[],
  coverSaleIds: readonly string[],
): boolean {
  return otherLiveSaleIds(state, loaded, coverSaleIds).length > 0;
}

/** What the rest of the page has already placed, which the section must not repeat. */
export type AlsoLiveScope = {
  /** The sales the cover shows; they are not rows. */
  coverSaleIds: readonly string[];
  /** Lots already placed on the page; a row's lead-lot picture is never one of them. */
  claimed: ReadonlySet<string>;
};

/**
 * The "Also live" section for two or more live sales: a compact row for each live sale the cover
 * does not show, soonest close first, at most two. The rows hold no lots (the lots section carries
 * them), so a row without a cover takes its lead lot from the lots the page has not placed
 * (`claimed`). When more live sales remain than the rows hold, the heading links to all of them. `null`
 * when the cover shows every live sale, so a single live sale keeps its "In this sale" hang.
 */
export function buildAlsoLive(
  state: LiveState,
  loaded: readonly HangSale[],
  now: Date,
  { coverSaleIds, claimed }: AlsoLiveScope,
): AlsoLiveVM | null {
  const others = otherLiveSaleIds(state, loaded, coverSaleIds);
  if (others.length === 0) return null;
  const byId = new Map(loaded.map((entry) => [entry.sale.id, entry]));
  const rows = others.slice(0, HOME_SECTION_LIMITS.alsoLive.max).flatMap((id): AlsoLiveRow[] => {
    const entry = byId.get(id);
    if (!entry) return [];
    const sale = atgDisplaySale(entry.sale, now);
    const typeLabel = deliveryLine(sale);
    const bidding = biddingOf(sale);
    const inRoomOnly = bidding.kind === "in-room";
    return [
      {
        id: sale.id,
        href: salePath(sale),
        title: sale.title,
        meta:
          entry.lotCount > 0 ? `${typeLabel} · ${formatSaleLotsLabel(entry.lotCount)}` : typeLabel,
        picture: pickSalePicture({
          cover: saleRowCover(sale),
          lots: entry.lots,
          featuredLotIds: sale.featuredLotIds,
          claimed,
        }),
        close: inRoomOnly ? null : saleCloseView(sale, now),
        roomLine: inRoomOnly
          ? homeInRoomLine({
              inRoomNow: sale.inRoomNow === true,
              startsAt: sale.startTime.toISOString(),
              now,
              timeZone: sale.timeZone || LONDON_TIME_ZONE,
            })
          : null,
        bidding,
        pill: atgSalePill(entry.sale, now),
      },
    ];
  });
  // The state counts every live sale; only the first few were read, so the link is judged on it.
  const liveBeyondCover = state.liveSaleIds.filter((id) => !coverSaleIds.includes(id)).length;
  return {
    rows,
    allLive:
      liveBeyondCover > rows.length
        ? { href: LIVE_SALES_HREF, label: `All live sales (${state.liveSaleIds.length})` }
        : null,
  };
}
