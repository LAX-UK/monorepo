import { atgDisplaySale } from "@/lib/catalog/atg-catalog-display";
import { pickSalePicture, saleRowCover } from "@/lib/home-sections/sale-picture";
import { coverDay } from "@/lib/marketing-cover/cover-time";
import {
  type MenuDepartmentLookup,
  balanceByDepartment,
  menuDepartmentOf,
} from "@/lib/marketing/menu-balance";
import { endedAt, pickResultsCovers } from "@/lib/marketing/results-page.vm";
import { formatWholeMoney } from "@/lib/money/currency";
import type { SaleListRow } from "@/lib/sale-list-row";
import { salePath } from "@/lib/seo/url";

/** Tiles the Results menu can show at its widest. */
export const MENU_RESULTS_LIMIT = 6;
/** Candidates read before the department balance. */
export const MENU_RESULTS_FETCH = 18;
/** How far back another department's sale counts for the balance. */
export const MENU_RESULTS_WINDOW_MS = 60 * 24 * 60 * 60 * 1000;

/** Where a tile's picture comes from: a lot on the work mat, staff's cover, or nothing (hatch). */
export type MenuResultPicture =
  | { kind: "work"; src: string }
  | { kind: "cover"; src: string; focal: { x: number; y: number } }
  | { kind: "none"; src: null };

/** One ended sale in the Results menu, ready to draw. */
export type MenuResultTile = {
  id: string;
  href: string;
  title: string;
  picture: MenuResultPicture;
  /** "Ended Thu 10 Dec". */
  line1: string;
  /** "Top lot £8,750", or "42 of 50 sold" when LAX holds no price (ATG sales); null when nothing sold. */
  line2: string | null;
};

export type MenuResults = { tiles: MenuResultTile[] };

/**
 * The sale's top lot picture (design 2.2), else its best sold lot with a picture (the Results
 * page's cover rule), whole on the mat; else the sale cover; else none (the hatch).
 */
function pictureFor(row: SaleListRow): MenuResultPicture {
  const summary = row.resultsSummary;
  if (summary?.state === "final") {
    const top = summary.topLot?.lotId;
    const topPicture = summary.topLots.find((lot) => lot.lotId === top)?.images[0];
    if (topPicture) return { kind: "work", src: topPicture };
  }
  const best = pickResultsCovers(row)[0];
  if (best) return { kind: "work", src: best.url };
  const picture = pickSalePicture({
    cover: saleRowCover(row.sale),
    lots: [],
    claimed: new Set(),
  });
  if (picture.kind === "cover") return { kind: "cover", src: picture.src, focal: picture.focal };
  return { kind: "none", src: null };
}

function figureLine(row: SaleListRow): string | null {
  const summary = row.resultsSummary;
  if (summary?.state !== "final") return null;
  if (summary.topLot?.priceWithPremium) {
    return `Top lot ${formatWholeMoney(summary.topLot.priceWithPremium, summary.currency)}`;
  }
  return summary.soldCount > 0 ? `${summary.soldCount} of ${summary.lotCount} sold` : null;
}

/**
 * The Results menu's tiles (design 2.2): ended sales whose results are final, newest close first,
 * at most two per department while another department has a sale in the last 60 days. Sales
 * still finalising, test sales and sales with no lots are left out. `null` when there is nothing
 * to show (Results stays a plain link).
 */
export function selectMenuResults(
  rows: readonly SaleListRow[],
  now: Date,
  departments: MenuDepartmentLookup = new Map(),
): MenuResults | null {
  const candidates = rows
    .filter(
      (row) =>
        !row.sale.isTest &&
        row.resultsSummary?.state === "final" &&
        row.resultsSummary.lotCount > 0,
    )
    .map((row) => ({ row, ended: endedAt(row) ?? row.sale.endTime }))
    .sort((a, b) => b.ended.getTime() - a.ended.getTime())
    .slice(0, MENU_RESULTS_FETCH);
  const picked = balanceByDepartment(candidates, MENU_RESULTS_LIMIT, {
    department: (c) => menuDepartmentOf(c.row.sale, departments),
    inWindow: (c) => now.getTime() - c.ended.getTime() <= MENU_RESULTS_WINDOW_MS,
  });
  if (picked.length === 0) return null;
  return {
    tiles: picked.map(({ row, ended }) => {
      const sale = atgDisplaySale(row.sale, now);
      return {
        id: sale.id,
        href: salePath(sale),
        title: sale.title,
        picture: pictureFor(row),
        line1: `Ended ${coverDay(ended, now)}`,
        line2: figureLine(row),
      };
    }),
  };
}
