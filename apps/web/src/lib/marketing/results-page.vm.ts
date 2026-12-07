import { atgDisplaySale } from "@/lib/catalog/atg-catalog-display";
import { lotWasSold } from "@/lib/lot/lot-outcome";
import { formatWholeMoney } from "@/lib/money/currency";
import type { SaleListRow } from "@/lib/sale-list-row";
import { salePath } from "@/lib/seo/url";
import {
  LONDON_TIME_ZONE,
  calendarYear,
  formatDayMonth,
  formatWeekday,
  toDate,
} from "@auction/datetime";
import type { Lot, Sale, SaleDeliveryMode } from "@auction/types";

/** The order the Sales view is in, said out loud. */
export const RESULTS_SORT_LABEL = "Newest first";

const MAX_COVERS = 2;

const DELIVERY_LABEL: Record<SaleDeliveryMode, string> = {
  online: "online",
  hybrid: "online and in the room",
  onsite: "in the room",
};

export type ResultsCover = { url: string; alt: string };

export type ResultsFigures =
  | { state: "finalising" }
  | {
      state: "final";
      /** "18 of 24". */
      sold: string;
      /** "£186,400"; null when nothing sold, so no bare zero is shown. */
      total: string | null;
    };

/** One top lot of a sale, as a small captioned tile (home's results rows only). */
export type ResultsStripTile = {
  lotId: string;
  href: string;
  /** The lot's title, shown on hover. */
  title: string;
  /** Under the picture: "Top lot" on the sale's true top lot, else "Lot 2" (or the title if the lot has no number). */
  label: string;
  imageUrl: string;
  /** "£8,750"; null for a lot of a sale run on ATG, which has no LAX price. */
  price: string | null;
  /** The tile link's name: "Lot 4, Estuary, Evening, sold for £8,750" (no number when the lot has none). */
  name: string;
};

/** The optional price strip of a row. Empty `tiles`: the row is text only. */
export type ResultsStripVM = {
  tiles: ResultsStripTile[];
  /** One note under the strip for a sale run on ATG ("Sold at LAX Auctions"); null otherwise. */
  note: string | null;
};

export type ResultsRowVM = {
  id: string;
  href: string;
  title: string;
  covers: ResultsCover[];
  /** "Ended Thu 15 Oct · online". */
  endedLabel: string;
  figures: ResultsFigures;
  actionLabel: "See results" | "View the sale";
  /** ISO instant the sale closed; the list is ordered by it. */
  endedAtIso: string;
  /** Set only where a row shows its top lots (home); the Results page leaves it unset. */
  strip?: ResultsStripVM;
};

function endedAt(row: SaleListRow): Date | null {
  const summary = row.resultsSummary;
  const fromSummary = summary?.state === "final" ? toDate(summary.endedAt) : null;
  return fromSummary ?? toDate(row.sale.endTime);
}

function endedLabel(sale: Sale, ended: Date | null, now: Date): string {
  const mode = DELIVERY_LABEL[sale.deliveryMode] ?? "";
  if (!ended) return mode ? `Ended · ${mode}` : "Ended";
  const when = `${formatWeekday(ended, LONDON_TIME_ZONE)} ${formatDayMonth(ended, LONDON_TIME_ZONE, now)}`;
  return mode ? `Ended ${when} · ${mode}` : `Ended ${when}`;
}

function isSold(lot: Lot): boolean {
  return lot.status === "ended" && lotWasSold(lot);
}

/** Up to two works for the cover: the top lot first, then other sold works, then any with an image. */
export function pickResultsCovers(row: SaleListRow): ResultsCover[] {
  const topLotId = row.resultsSummary?.state === "final" ? row.resultsSummary.topLot?.lotId : null;
  const withImage = row.lots.filter((lot) => lot.images[0]);
  const rank = (lot: Lot) => (lot.id === topLotId ? 0 : isSold(lot) ? 1 : 2);
  return [...withImage]
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, MAX_COVERS)
    .map((lot) => ({ url: lot.images[0] as string, alt: lot.title }));
}

function figuresFor(row: SaleListRow): ResultsFigures | null {
  const summary = row.resultsSummary;
  if (!summary) return null;
  if (summary.state === "finalising") return { state: "finalising" };
  const total = summary.soldCount > 0 ? summary.totalWithPremium : null;
  return {
    state: "final",
    sold: `${summary.soldCount} of ${summary.lotCount}`,
    total: total ? formatWholeMoney(total, summary.currency) : null,
  };
}

/**
 * One row per ended sale that has lots and a results summary, newest close first.
 * A sale with no lots has nothing to show, so it is left out.
 */
export function buildResultsRows(rows: readonly SaleListRow[], now = new Date()): ResultsRowVM[] {
  const built: ResultsRowVM[] = [];
  for (const row of rows) {
    const figures = figuresFor(row);
    if (!figures || row.lotCount === 0) continue;
    const sale = atgDisplaySale(row.sale);
    const ended = endedAt(row);
    built.push({
      id: sale.id,
      href: salePath(sale),
      title: sale.title,
      covers: pickResultsCovers(row),
      endedLabel: endedLabel(sale, ended, now),
      figures,
      actionLabel: figures.state === "finalising" ? "View the sale" : "See results",
      endedAtIso: ended?.toISOString() ?? "",
    });
  }
  return built.sort((a, b) => b.endedAtIso.localeCompare(a.endedAtIso));
}

/** Years in which at least one sale with results closed, newest first. */
export function resultsYears(rows: readonly SaleListRow[]): number[] {
  const years = new Set<number>();
  for (const row of rows) {
    if (!row.resultsSummary || row.lotCount === 0) continue;
    const ended = endedAt(row);
    if (ended) years.add(calendarYear(ended, LONDON_TIME_ZONE));
  }
  return [...years].sort((a, b) => b - a);
}
