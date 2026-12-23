import { formatWholeMoney } from "@/lib/format-currency";
import type { HomeResultsBand } from "@/lib/home-sections/types";
import { RECENT_RESULTS_HREF } from "@/lib/marketing/recent-results-link";
import {
  type ResultsRowVM,
  type ResultsStripTile,
  type ResultsStripVM,
  buildResultsRows,
} from "@/lib/marketing/results-page.vm";
import type { SaleListRow } from "@/lib/sale-list-row";
import { lotPath } from "@/lib/seo/url";
import { type SaleResultTopLot, minorUnitsToMoneyString } from "@auction/domain";
import { SALE_PLATFORM_WORDS } from "@auction/domain/sale-words";

/** The home band shows the latest sale only; the rest are a click away on Results. */
export const HOME_RESULTS_ROWS_MAX = 1;

/** The one note under an ATG sale's strip: LAX holds no price for those lots. */
export const ATG_SOLD_NOTE = SALE_PLATFORM_WORDS.atg.sold;

const LABEL_TITLE_MAX = 24;

function truncated(title: string): string {
  return title.length > LABEL_TITLE_MAX
    ? `${title.slice(0, LABEL_TITLE_MAX - 1).trimEnd()}…`
    : title;
}

/**
 * One tile. "Top lot" goes to the lot the summary names as the top lot, wherever it sits in the
 * list; a sale whose top lot is not listed (no picture) has no such tile, and an ATG sale (lots
 * ordered by number, no prices) reads "Lot N" on every tile.
 */
function tileOf(lot: SaleResultTopLot, topLotId: string | undefined, atg: boolean) {
  // The first picture only: the summary carries just the primary one, drawn with bidCardSrcSet.
  const imageUrl = lot.images[0];
  if (!imageUrl) return null;
  const price =
    !atg && lot.price
      ? formatWholeMoney(minorUnitsToMoneyString(BigInt(lot.price.amountMinor)), lot.price.currency)
      : null;
  const hasNumber = lot.lotNumber != null;
  const number = hasNumber ? `Lot ${lot.lotNumber}` : "";
  const sale = atg
    ? `sold on ${SALE_PLATFORM_WORDS.atg.name}`
    : price
      ? `sold for ${price}`
      : "sold";
  const label = lot.lotId === topLotId ? "Top lot" : hasNumber ? number : truncated(lot.title);
  return {
    lotId: lot.lotId,
    href: lotPath({ id: lot.lotId, title: lot.title }),
    title: lot.title,
    label,
    imageUrl,
    price,
    name: [number, lot.title, sale].filter(Boolean).join(", "),
  } satisfies ResultsStripTile;
}

/** The strip: the sale's top lots that have a picture, in the order the API lists them. */
export function resultsStrip(row: SaleListRow): ResultsStripVM {
  const summary = row.resultsSummary;
  if (summary?.state !== "final") return { tiles: [], note: null };
  const atg = summary.soldAtLaxAuctions;
  const topLotId = summary.topLot?.lotId;
  const tiles = summary.topLots.flatMap((lot) => tileOf(lot, topLotId, atg) ?? []);
  return { tiles, note: atg && tiles.length > 0 ? ATG_SOLD_NOTE : null };
}

/**
 * The latest sale's result row: final results with at least one lot sold. A sale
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
    return { ...vm, strip: row ? resultsStrip(row) : { tiles: [], note: null } };
  });
  return {
    subtitle: input.subtitle,
    seeAll: { href: RECENT_RESULTS_HREF, label: "All results" },
    rows,
  };
}
