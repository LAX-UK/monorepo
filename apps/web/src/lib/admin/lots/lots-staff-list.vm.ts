import { buildListHref } from "@/lib/admin/admin-list-params";
import { adminLotEditHref, adminLotHref } from "@/lib/admin/catalog-route-helpers";
import { adminLotListPath } from "@/lib/admin/catalog-routes";
import type { AdminLotTableRow } from "@/lib/admin/catalog/lot-table-row";
import { type LotLensId, lotLensHref } from "@/lib/admin/catalog/lots-lenses";
import type { CatalogActiveFilterChip, CatalogSegmentItem } from "@/lib/admin/catalog/types";
import { panelParamRedirect } from "@/lib/admin/list-record";
import type { SaleSegment } from "@/lib/admin/sales/sale-state-line";
import { staffLotPhaseStatus, staffStatus } from "@/lib/admin/staff-kit-status";
import type { AdminKpiTrendBundle } from "@/lib/data/http/admin-kpi-trends.server";
import type { AdminLotsListSummary } from "@/lib/data/http/admin-lots-summary.server";
import { lotAuctionTypeLabel } from "@/lib/presenters/lot-auction-type/lot-auction-type-registry";
import { staffLotStateOf } from "@auction/domain";
import {
  type AttentionStripItem,
  type Metric,
  type DataView as StaffDataView,
  type StatusPresentation,
  type TeamView,
  formatStaffMoney,
  formatStaffNumber,
  metricChange,
  viewQuery,
} from "@auction/staff-ui";
import { ATG_RUNS_ON_HINT, type LotStatus, type SaleStatus, atgLotMoveBlock } from "@auction/types";

export type LotsListSearch = Record<string, string | string[] | undefined>;

/** One lot as the staff list shows it; plain data, so it crosses to the client as is. */
export type LotsStaffRow = {
  id: string;
  title: string;
  lotNumber: number | null;
  thumbnailUrl: string | null;
  artist: string | null;
  saleId: string | null;
  saleTitle: string | null;
  saleHref: string | null;
  /** The sale's status; null when the sale could not be read. */
  saleStatus: SaleStatus | null;
  /** Where the lot sits in its sale's featured lots (1 is first); null when it is not featured. */
  featuredRank: number | null;
  /** How many lots its sale features, stale ids included: the list is full at 12. */
  saleFeaturedCount: number;
  /** "Lot 12 · Ada Lovelace"; null when the lot has neither yet. */
  context: string | null;
  /** The line under the title, in segments: the context, then where the lot sells when on ATG. */
  line: SaleSegment[];
  statusCode: LotStatus;
  status: StatusPresentation;
  auctionType: string;
  /** "£2,000–£3,000"; null when no estimate is set. */
  estimate: string | null;
  /** The hammer price; null until the lot has bids. */
  hammer: string | null;
  /** "From £500.00" for a lot that has not opened yet. */
  startingFrom: string | null;
  endsAt: string;
  addedAt: string;
  href: string;
  editHref: string;
  photos: number;
  inDraftSale: boolean;
  canDelete: boolean;
  hasWinner: boolean;
  /** When the seller asked to withdraw the lot, if a request is waiting. */
  withdrawalRequestedAt: string | null;
  /** The lot sells on ATG: its status is read from its sale and what ATG reported of it. */
  onAtg?: boolean;
};

/** The table formatters write a dash for "nothing"; the kit draws its own empty value. */
function present(value: string | undefined): string | null {
  const text = value?.trim();
  return text && text !== "—" ? text : null;
}

/** The hammer ATG reported, as the list prints money; null when there is none to show. */
function atgHammer(hammerPrice: string | null): string | null {
  const amount = hammerPrice === null ? Number.NaN : Number.parseFloat(hammerPrice);
  return Number.isFinite(amount) ? formatStaffMoney(Math.round(amount * 100)) : null;
}

/** The line under a lot's title: "Lot 12", the artist, and where it sells when that is ATG. */
function lotLine(row: AdminLotTableRow, onAtg: boolean): SaleSegment[] {
  const facts = [row.lotNumber != null ? `Lot ${row.lotNumber}` : null, row.artistLabel]
    .filter((text): text is string => Boolean(text))
    .map((text): SaleSegment => ({ text, tone: "default" }));
  return onAtg ? [...facts, { text: "On ATG", tone: "muted", hint: ATG_RUNS_ON_HINT }] : facts;
}

export function toLotsStaffRows(
  rows: readonly AdminLotTableRow[],
  withdrawalRequestedAt: Readonly<Record<string, string>> = {},
  now: Date = new Date(),
): LotsStaffRow[] {
  return rows.map((row) => {
    // A lot on ATG reads as its sale and ATG say; any other lot reads as LAX stores it.
    const atgState = row.staff ? staffLotStateOf(row.staff, now) : null;
    return {
      ...(atgState ? { onAtg: true } : {}),
      id: row.id,
      title: row.title,
      lotNumber: row.lotNumber,
      thumbnailUrl: row.thumbnailUrl,
      artist: row.artistLabel,
      saleId: row.saleId,
      saleTitle: row.saleTitle,
      saleStatus: row.saleStatus,
      featuredRank: row.featuredRank,
      saleFeaturedCount: row.saleFeaturedCount,
      saleHref: row.saleId ? `/admin/sales/${row.saleId}` : null,
      context:
        [row.lotNumber != null ? `Lot ${row.lotNumber}` : null, row.artistLabel]
          .filter(Boolean)
          .join(" · ") || null,
      statusCode: row.status,
      line: lotLine(row, atgState !== null),
      status: atgState
        ? staffLotPhaseStatus(atgState.phase)
        : staffStatus("lot", row.status, { lot: { hasWinner: row.hasWinner } }),
      auctionType: lotAuctionTypeLabel(row.auctionType),
      estimate: present(row.estimateDisplay.primary),
      // A lot on ATG has no LAX price: ATG's hammer shows once the lot is sold, which is once its
      // auction is closed.
      hammer: atgState
        ? atgState.phase === "sold" && row.staff
          ? atgHammer(row.staff.hammerPrice)
          : null
        : present(row.hammerDisplay.primary),
      startingFrom: atgState ? null : present(row.hammerDisplay.secondary),
      endsAt: row.endTimeIso,
      addedAt: row.createdAtIso,
      href: adminLotHref(row.id),
      editHref: adminLotEditHref(row.id),
      photos: row.imageCount,
      inDraftSale: row.saleStatus === "draft",
      // A lot ATG holds goes only where the server would let it: no bids, not sold.
      canDelete:
        row.canDelete &&
        (!atgState ||
          !row.staff ||
          atgLotMoveBlock({
            sold: row.staff.outcome === "sold",
            numberOfBids: row.staff.numberOfBids,
          }) === null),
      hasWinner: row.hasWinner,
      withdrawalRequestedAt: withdrawalRequestedAt[row.id] ?? null,
    };
  });
}

/** Status filter, as the lots API understands it. */
export const LOT_STATUS_FILTERS = [
  { value: "draft", label: "Draft" },
  { value: "scheduled", label: "Upcoming" },
  { value: "active", label: "Live" },
  { value: "ended", label: "Ended" },
  { value: "cancelled", label: "Withdrawn" },
] as const;

/** The list URL with `patch` applied; any filter change returns to the first page. */
export function lotsListHref(
  current: LotsListSearch,
  patch: Record<string, string | number | null | undefined>,
): string {
  const base: LotsListSearch = { ...current };
  for (const key of ["error", "success", "period", "lot"]) delete base[key];
  return buildListHref(adminLotListPath(), base, { offset: null, ...patch });
}

/**
 * An old panel link (`/admin/lots?lot=ID`) opens the lot's page now, still in the list it named;
 * null when there is no `?lot=`.
 */
export function lotPanelRedirect(current: LotsListSearch): string | null {
  return panelParamRedirect(current, "lot", adminLotHref);
}

/** The lenses as view tabs, each with its count. */
export function lotsViews(lenses: readonly CatalogSegmentItem[]): StaffDataView[] {
  return lenses.map((lens) => ({
    id: lens.id,
    label: lens.label,
    href: lens.href,
    ...(lens.badge !== undefined ? { count: lens.badge } : {}),
  }));
}

/**
 * Views of the lots list everyone sees, beyond the lens tabs: combinations of the list's own
 * filters. Fixed here, never edited.
 */
export function lotsTeamViews(): TeamView[] {
  const view = (id: string, label: string, patch: Record<string, string>) => {
    const [path, rest = ""] = lotsListHref({}, patch).split("?");
    const query = viewQuery(rest);
    return { id: `team-${id}`, label, href: `${path}?${query}`, query };
  };
  return [
    view("drafts-missing-photos", "Drafts missing photos", { status: "draft", needsPhotos: "1" }),
    view("live-ending-first", "Live, ending soonest", { status: "active", sort: "endingAsc" }),
    view("ended-by-hammer", "Ended, highest hammer first", {
      status: "ended",
      sort: "hammerDesc",
    }),
  ];
}

/** What an empty lots tab says: its own words, as the Sales tabs do. */
export type LotsEmptyCopy = { title: string; description: string; offersNewLot: boolean };

const EMPTY_TAB_COPY: Record<LotLensId, LotsEmptyCopy> = {
  all: {
    title: "No lots yet",
    description: "Create the first draft lot, then add its photos and assign a seller.",
    offersNewLot: true,
  },
  draft: { title: "No drafts.", description: "A new lot starts here.", offersNewLot: true },
  upcoming: {
    title: "Nothing is upcoming.",
    description: "Lots on a sale that has not started appear here.",
    offersNewLot: false,
  },
  live: {
    title: "No lot is live right now.",
    description: "Lots open for bidding appear here.",
    offersNewLot: false,
  },
  ended: {
    title: "No lot has ended yet.",
    description: "Lots appear here once their sale has closed.",
    offersNewLot: false,
  },
  withdrawn: {
    title: "No withdrawn lots.",
    description: "Lots taken out of their sale appear here.",
    offersNewLot: false,
  },
  ending: {
    title: "No lot is ending soon.",
    description: "Live lots that close in the next 72 hours appear here.",
    offersNewLot: false,
  },
  attention: {
    title: "No draft lots are missing photos.",
    description: "Drafts without photos appear here.",
    offersNewLot: false,
  },
  withdrawals: {
    title: "No withdrawal requests",
    description: "When a seller asks to withdraw a lot, the lot appears here for a decision.",
    offersNewLot: false,
  },
};

export function lotsEmptyCopy(lens: LotLensId): LotsEmptyCopy {
  return EMPTY_TAB_COPY[lens];
}

/** Work waiting on the catalogue desk, each linking to the view that holds it. */
export function lotsAttention(
  search: LotsListSearch,
  counts: { withdrawalsPending: number; draftsMissingPhotos: number },
): AttentionStripItem[] {
  const noun = (count: number, one: string, many: string) => (count === 1 ? one : many);
  return [
    {
      id: "withdrawals",
      count: counts.withdrawalsPending,
      label: noun(
        counts.withdrawalsPending,
        "seller has asked to withdraw a lot",
        "sellers have asked to withdraw lots",
      ),
      href: lotsListHref(search, { lens: "withdrawals", status: null, needsPhotos: null }),
      actionLabel: "Decide",
      tone: "warning",
    },
    {
      id: "photos",
      count: counts.draftsMissingPhotos,
      label: noun(
        counts.draftsMissingPhotos,
        "draft lot has no photos",
        "draft lots have no photos",
      ),
      href: lotsListHref(search, { lens: "attention", status: "draft", needsPhotos: "1" }),
      actionLabel: "Add photos",
      tone: "neutral",
    },
  ];
}

/** The daily series behind the lots summary, each null when it could not be loaded. */
export type LotsMetricTrends = {
  /** Lots open for bidding each day. */
  live?: AdminKpiTrendBundle | null;
  /** Lots that ended each day. */
  ended?: AdminKpiTrendBundle | null;
  /** Lots added each day. */
  added?: AdminKpiTrendBundle | null;
  /** Hammer of lots ended each day. */
  hammer?: AdminKpiTrendBundle | null;
};

const trendDays = (trends: LotsMetricTrends) =>
  Math.max(
    0,
    ...[trends.live, trends.ended, trends.added, trends.hammer].map(
      (trend) => trend?.dailyCounts.length ?? 0,
    ),
  );

/** The period line over the lots summary: counts are now, the trends cover the period. */
export function lotsMetricsPeriod(trends: LotsMetricTrends): string {
  const days = trendDays(trends);
  return days > 1 ? `All lots · daily trends over the last ${days} days` : "All lots";
}

/** A count's daily series, what it counts, and its change against the period before. */
function lotTrend(
  trend: AdminKpiTrendBundle | null | undefined,
  what: string,
  rise: "good" | "bad" | "neutral",
): Pick<Metric, "trend" | "trendLabel" | "comparison"> {
  const days = trend?.dailyCounts.length ?? 0;
  if (!trend || days < 2) return {};
  const change = metricChange({
    current: trend.currentTotal,
    prior: trend.priorTotal,
    basis: `${what.toLowerCase()}, vs previous ${days} days`,
    rise,
  });
  return {
    trend: trend.dailyCounts,
    trendLabel: `${what}, last ${days} days`,
    ...(change ? { comparison: change } : {}),
  };
}

/**
 * Headline numbers across every lot, from the lots summary. The counts link to their view. Each
 * carries the daily series closest to it, named on hover and in the change: lots open each day
 * beside Live, lots ended each day beside Ending, lots added each day beside Drafts, and hammer of
 * lots ended each day beside the hammer total.
 */
export function lotsMetrics(
  summary: AdminLotsListSummary,
  trends: LotsMetricTrends = {},
): Metric[] {
  const hammer = Number.parseFloat(summary.totalHammerValue);
  return [
    {
      id: "live",
      label: "Live",
      value: formatStaffNumber(summary.liveCount),
      tone: summary.liveCount > 0 ? "positive" : "neutral",
      href: lotLensHref("live", {}),
      ...lotTrend(trends.live, "Lots open for bidding each day", "good"),
    },
    {
      id: "ending",
      label: "Ending in 24 hours",
      value: formatStaffNumber(summary.endingSoonCount),
      tone: summary.endingSoonCount > 0 ? "attention" : "neutral",
      href: lotLensHref("ending", {}),
      ...lotTrend(trends.ended, "Lots ended each day", "neutral"),
    },
    {
      id: "draft",
      label: "Drafts",
      value: formatStaffNumber(summary.draftCount),
      href: lotLensHref("draft", {}),
      ...lotTrend(trends.added, "Lots added each day", "good"),
    },
    {
      id: "hammer",
      label: "Hammer total",
      value: formatStaffMoney(Math.round((Number.isFinite(hammer) ? hammer : 0) * 100)),
      ...lotTrend(trends.hammer, "Hammer of lots ended each day", "good"),
    },
  ];
}

/**
 * The filters in force beyond the view tab, as chips, the search included so a no-results list
 * names what it looked for. The sort shows in the column headers, so it is not repeated.
 */
export function lotsFilterChips(chips: readonly CatalogActiveFilterChip[]) {
  return chips
    .filter((chip) => chip.id !== "sort")
    .map((chip) => ({ id: chip.id, label: chip.label, clearHref: chip.clearHref }));
}

/** "1–50 of 312 lots", or "1–50 lots" while the total is not known. */
export function lotsRangeSummary(offset: number, shown: number, total: number | undefined) {
  const range = `${formatStaffNumber(offset + 1)}–${formatStaffNumber(offset + shown)}`;
  if (total === undefined) return `${range} lots`;
  return `${range} of ${formatStaffNumber(total)} ${total === 1 ? "lot" : "lots"}`;
}

/** The server's default order: newest lots first. */
export const LOTS_DEFAULT_SORT = { columnId: "added", direction: "desc" as const };

/**
 * Column sort to the server's sort keys. The lots API sorts by when a lot was added (newest
 * first, the default), by ending time (soonest first, or most recently ended) and by hammer.
 */
export function lotsSortHref(
  current: LotsListSearch,
  sort: { columnId: string; direction: "asc" | "desc" },
): string {
  if (sort.columnId === "ends") {
    return lotsListHref(current, { sort: sort.direction === "asc" ? "endingAsc" : "endedDesc" });
  }
  if (sort.columnId === "hammer") return lotsListHref(current, { sort: "hammerDesc" });
  return lotsListHref(current, { sort: null });
}

export function lotsSortState(sort: string | undefined) {
  switch (sort) {
    case "endingAsc":
      return { columnId: "ends", direction: "asc" as const };
    case "endedDesc":
      return { columnId: "ends", direction: "desc" as const };
    case "hammerDesc":
      return { columnId: "hammer", direction: "desc" as const };
    default:
      return LOTS_DEFAULT_SORT;
  }
}
