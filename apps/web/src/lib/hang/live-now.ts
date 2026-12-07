import { type HangSale, type HomeHangVM, buildHomeHang, planHomeHang } from "@/lib/hang/home-hang";
import { type SaleCloseView, saleCloseView } from "@/lib/time/sale-close";
import { type HomeStateResult, liveTabSaleIds } from "@auction/domain";
import { HANG_MAX_WORKS } from "@auction/marketing-ui/hang/hang-layout";
import type { Lot } from "@auction/types";

export type LiveNowTab = {
  saleId: string;
  /** The sale title. */
  title: string;
  /**
   * What the sale says about its close, by the one close-line rule: "Closes in 2 days", "Lots
   * close from Thu 12 Nov, 18:00 GMT", "Lots closing now" or "In the room now". `null` when a sale
   * run on ATG has nothing to say.
   */
  close: SaleCloseView | null;
  hang: HomeHangVM;
};

export type LiveNowVM = {
  /** The tab open on the server: the lead sale, which is also on the cover. */
  defaultSaleId: string;
  tabs: LiveNowTab[];
  /** The calendar's Live tab, for the sales that have no tab. */
  allLive: { href: string; label: string };
};

export const ALL_LIVE_SALES_LINK = { href: "/sales?tab=live", label: "All live sales" } as const;

/** The tab's accessible name: "Works on Paper, closes in 2 days". */
export function liveTabName(tab: Pick<LiveNowTab, "title" | "close">): string {
  if (!tab.close) return tab.title;
  return `${tab.title}, ${tab.close.text.charAt(0).toLowerCase()}${tab.close.text.slice(1)}`;
}

/**
 * The hang of one live sale, for its tab. Works the cover already shows are left out, so no
 * work appears twice. `null` when fewer than two works with photographs remain.
 */
function tabHang(
  saleId: string,
  loaded: readonly HangSale[],
  heroLotIds: ReadonlySet<string>,
  now: Date,
): HomeHangVM | null {
  const plan = planHomeHang({ state: "live", leadSaleId: saleId, resultsBandSaleIds: [] }, loaded);
  const available: Lot[] = (plan?.candidates ?? []).filter((lot) => !heroLotIds.has(lot.id));
  return buildHomeHang(plan, available.slice(0, HANG_MAX_WORKS), now);
}

/**
 * The "Live now" section for two or more live sales: one tab per sale, soonest close first, at
 * most three. `leadHang` is the lead sale's hang as the page already placed it. `null` when
 * fewer than two sales can show a hang, so the page keeps its single "In this sale" hang.
 */
export function buildLiveNow(
  state: Pick<HomeStateResult, "liveSaleIds" | "leadSaleId">,
  loaded: readonly HangSale[],
  leadHang: HomeHangVM | null,
  heroLotIds: ReadonlySet<string>,
  now: Date,
): LiveNowVM | null {
  if (state.liveSaleIds.length < 2) return null;
  const byId = new Map(loaded.map((entry) => [entry.sale.id, entry]));
  const tabs = liveTabSaleIds(state.liveSaleIds, state.leadSaleId).flatMap(
    (saleId): LiveNowTab[] => {
      const entry = byId.get(saleId);
      if (!entry) return [];
      const hang =
        saleId === state.leadSaleId ? leadHang : tabHang(saleId, loaded, heroLotIds, now);
      if (!hang) return [];
      return [{ saleId, title: entry.sale.title, close: saleCloseView(entry.sale, now), hang }];
    },
  );
  const first = tabs[0];
  if (!first || tabs.length < 2) return null;
  const lead = tabs.find((tab) => tab.saleId === state.leadSaleId) ?? first;
  return { defaultSaleId: lead.saleId, tabs, allLive: ALL_LIVE_SALES_LINK };
}
