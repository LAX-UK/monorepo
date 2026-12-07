import { formatWholeMoney } from "@/lib/format-currency";
import type { HomeResultsBand } from "@/lib/home-sections/types";
import { RECENT_RESULTS_HREF } from "@/lib/marketing/recent-results-link";
import {
  type ResultsRowVM,
  type ResultsStripTile,
  buildResultsRows,
} from "@/lib/marketing/results-page.vm";
import type { SaleListRow } from "@/lib/sale-list-row";
import { lotPath } from "@/lib/seo/url";
import type { SaleResultTopLot } from "@auction/domain";

/** The most sales the home band shows. */
export const HOME_RESULTS_ROWS_MAX = 3;

export const ATG_SOLD_CAPTION = "Sold at LAX Auctions";

function tileOf(lot: SaleResultTopLot, rank: number, atg: boolean): ResultsStripTile | null {
  const imageUrl = lot.images[0];
  if (!imageUrl) return null;
  const price =
    !atg && lot.price ? formatWholeMoney(lot.price.amountMinor / 100, lot.price.currency) : null;
  const number = lot.lotNumber == null ? "Lot" : `Lot ${lot.lotNumber}`;
  const sale = atg ? "sold at LAX Auctions" : price ? `sold for ${price}` : "sold";
  return {
    lotId: lot.lotId,
    href: lotPath({ id: lot.lotId, title: lot.title }),
    label: rank === 0 ? "Top lot" : number,
    imageUrl,
    price,
    caption: atg ? ATG_SOLD_CAPTION : null,
    name: [number, lot.title, sale].filter(Boolean).join(", "),
  };
}

/** The strip's tiles: the sale's top lots that have a picture, ranked as the API ranks them. */
export function resultsStripTiles(row: SaleListRow): ResultsStripTile[] {
  const summary = row.resultsSummary;
  if (summary?.state !== "final") return [];
  const atg = summary.soldAtLaxAuctions;
  return summary.topLots.flatMap((lot, rank) => tileOf(lot, rank, atg) ?? []);
}

/**
 * Up to three sale result rows, newest first: final results with at least one lot sold. A sale
 * with pending results or nothing sold is left out; none qualifying hides the section.
 */
export function buildResultsBand(input: {
  /** The sales of the results window, as the home state ordered them. */
  rows: readonly SaleListRow[];
  subtitle: string;
  now: Date;
}): HomeResultsBand | null {
  const sold = input.rows.filter(
    (row) => row.resultsSummary?.state === "final" && row.resultsSummary.soldCount > 0,
  );
  const built = buildResultsRows(sold, input.now).slice(0, HOME_RESULTS_ROWS_MAX);
  if (built.length === 0) return null;
  const byId = new Map(sold.map((row) => [row.sale.id, row]));
  const rows: ResultsRowVM[] = built.map((vm) => {
    const row = byId.get(vm.id);
    return { ...vm, strip: { tiles: row ? resultsStripTiles(row) : [] } };
  });
  return {
    subtitle: input.subtitle,
    seeAll: { href: RECENT_RESULTS_HREF, label: "All results" },
    rows,
  };
}
