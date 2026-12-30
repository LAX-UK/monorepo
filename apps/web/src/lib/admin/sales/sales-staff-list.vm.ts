import { buildListHref } from "@/lib/admin/admin-list-params";
import {
  adminSaleEditHref,
  adminSaleHref,
  adminSaleSetupHref,
} from "@/lib/admin/catalog-route-helpers";
import type { AdminSaleBoardRow } from "@/lib/admin/catalog/sale-table-row";
import {
  SALE_LENS_IDS,
  SALE_SETTLEMENT_FILTERS,
  SALE_SETTLEMENT_LABELS,
  type SaleLensId,
  resolveSaleListView,
} from "@/lib/admin/catalog/sales-lenses";
import type { CatalogActiveFilterChip, CatalogSegmentItem } from "@/lib/admin/catalog/types";
import { panelParamRedirect } from "@/lib/admin/list-record";
export { lotCountLabel } from "@/lib/admin/sales/sale-state-line";
import {
  SALE_LENS_DEFAULT_SORT,
  isSaleListSortKey,
  saleSortColumnOf,
  saleSortKeyOf,
} from "@/lib/admin/sales-list-sort";
import {
  ATG_ATTENTION_COPY,
  ATG_ATTENTION_PARAM,
  type AtgAttentionRead,
  atgAttentionHref,
  atgAttentionLabel,
  waitingAtgAttention,
} from "@/lib/admin/sales/atg-attention";
import { type SaleAtgActionFacts, saleAtgActionFacts } from "@/lib/admin/sales/sale-atg-actions";
import { staffSaleStateOf } from "@/lib/admin/sales/sale-staff-state-of";
import {
  type SaleStateLine,
  type SaleWhen,
  saleStateLine,
  saleWhen,
} from "@/lib/admin/sales/sale-state-line";
import { staffSaleStateStatus } from "@/lib/admin/staff-kit-status";
import type { AdminSalesListSummary } from "@/lib/data/http/admin-sales-summary.server";
import { deliveryModeShortLabel } from "@/lib/presenters/delivery-mode/delivery-mode-registry";
import { salePath } from "@/lib/seo/url";
import { type AtgAttentionKind, parseMoneyToMinorUnits } from "@auction/domain";
import {
  type AttentionStripItem,
  type MetricCellItem,
  type DataView as StaffDataView,
  type StatusPresentation,
  formatStaffMoney,
  formatStaffNumber,
} from "@auction/staff-ui";
import type { SaleStatus } from "@auction/types";
import { isSaleroomDeliveryMode } from "@auction/validators";

export const SALES_LIST_PATH = "/admin/sales";

export type SalesListSearch = Record<string, string | string[] | undefined>;

/** One sale as the staff list shows it; plain data, so it crosses to the client as is. */
export type SalesStaffRow = {
  id: string;
  title: string;
  coverImageUrl: string | null;
  /** The status LAX stores; the badge shows `status`, which follows the state staff see. */
  statusCode: SaleStatus;
  status: StatusPresentation;
  /** "Online", "Onsite" or "Hybrid". */
  delivery: string;
  saleroom: boolean;
  lotCount: number;
  /** The line under the title: department, where it runs and its lots, then the state notes. */
  line: SaleStateLine;
  startsAt: string;
  endsAt: string | null;
  addedAt: string;
  /** Which moment the row names, and what it is called. */
  when: SaleWhen;
  href: string;
  editHref: string | null;
  publicHref: string;
  canDelete: boolean;
  /** Test sale: the row carries a "Test" badge. */
  isTest?: boolean;
  /** Set only while ATG owns the sale: what its actions depend on, and why the lifecycle ones are refused. */
  atg?: SaleAtgActionFacts;
};

export type SalesStaffRowContext = {
  now: Date;
  /** The department a sale's category names, when known. */
  departmentOf?: (categoryId: string) => string | undefined;
};

/** What a sale with no name is called in the list. */
export const UNTITLED_SALE = "Untitled sale";

/**
 * A draft with no title and no lots: a sale somebody started and left. It has nothing to show, so
 * the list draws it as a plain row: the hatched cover, one line of facts and no notes.
 */
export function isJunkDraft(
  row: Pick<AdminSaleBoardRow, "status" | "title" | "lotCount">,
): boolean {
  if (row.status !== "draft" || row.lotCount > 0) return false;
  const title = row.title.trim();
  return title === "" || title.toLowerCase() === UNTITLED_SALE.toLowerCase();
}

export function toSalesStaffRows(
  rows: readonly AdminSaleBoardRow[],
  context: SalesStaffRowContext,
): SalesStaffRow[] {
  const { now } = context;
  return rows.map((row) => {
    const delivery = deliveryModeShortLabel(row.deliveryMode);
    const { facts, state } = staffSaleStateOf(row.staff, row, now);
    const department = row.categoryId ? context.departmentOf?.(row.categoryId) : undefined;
    const atg = saleAtgActionFacts(state, facts, row.atgWhiteLabelUrl, now);
    const junk = isJunkDraft(row);
    const line = saleStateLine({
      state,
      facts,
      now,
      delivery,
      lotCount: row.lotCount,
      department,
      distribution: row.atgDistribution,
    });
    return {
      ...(row.isTest ? { isTest: true } : {}),
      ...(atg ? { atg } : {}),
      id: row.saleId,
      title: row.title.trim() === "" ? UNTITLED_SALE : row.title,
      coverImageUrl: junk ? null : row.coverImageUrl,
      statusCode: row.status,
      status: staffSaleStateStatus(state),
      delivery,
      saleroom: isSaleroomDeliveryMode(row.deliveryMode),
      lotCount: row.lotCount,
      line: junk ? { ...line, notes: [] } : line,
      startsAt: row.startTimeIso,
      endsAt: row.endTimeIso,
      addedAt: row.createdAtIso,
      when: saleWhen({
        state,
        atgAuctionType: row.staff?.atgAuctionType ?? null,
        startsAt: row.startTimeIso,
        endsAt: row.endTimeIso,
        now,
      }),
      href: adminSaleHref(row.saleId),
      editHref:
        row.status === "draft" || row.status === "scheduled" ? adminSaleEditHref(row.saleId) : null,
      publicHref: salePath({ id: row.saleId, title: row.title }),
      canDelete: row.canDelete,
    };
  });
}

/** The list URL with `patch` applied; any change returns to the first page. */
export function salesListHref(
  current: SalesListSearch,
  patch: Record<string, string | number | null | undefined>,
): string {
  const base: SalesListSearch = { ...current };
  for (const key of ["error", "success", "period", "sale"]) delete base[key];
  return buildListHref(SALES_LIST_PATH, base, { offset: null, ...patch });
}

/**
 * An old panel link (`/admin/sales?sale=ID`) opens the sale's page now, still in the list it
 * named; null when there is no `?sale=`.
 */
export function salePanelRedirect(current: SalesListSearch): string | null {
  return panelParamRedirect(current, "sale", adminSaleHref);
}

/**
 * An old link names its tab or filter in `lens`, `lifecycle` or `status` (Closed, Settled, Needs
 * setup, a stored status). This is the one place that turns it into the current form, e.g.
 * `lens=closed` into `lens=ended&settlement=to_settle`; null when the link is already current.
 */
export function salesLegacyViewRedirect(current: SalesListSearch): string | null {
  const firstOf = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const lens = firstOf(current.lens).trim().toLowerCase();
  const legacyLens = lens !== "" && !(SALE_LENS_IDS as readonly string[]).includes(lens);
  if (!legacyLens && !firstOf(current.lifecycle) && !firstOf(current.status)) return null;
  const view = resolveSaleListView(current);
  return salesListHref(current, {
    lens: view.lens === "all" ? null : view.lens,
    lifecycle: null,
    status: null,
    settlement: view.settlement ?? null,
    needsSetup: view.needsSetup ? "1" : null,
  });
}

/**
 * A link to a tab. It drops what belongs to the tab the viewer is on (settlement, setup) and the
 * retired lifecycle and status params; `filters` are the ones the new tab starts with.
 */
function tabHref(
  search: SalesListSearch,
  lens: SaleLensId,
  filters: Record<string, string> = {},
): string {
  return salesListHref(search, {
    lens,
    ...filters,
    lifecycle: null,
    status: null,
    settlement: null,
    ...(filters.needsSetup ? {} : { needsSetup: null }),
  });
}

/** The lifecycle lenses as view tabs, each with its count. */
export function salesViews(lenses: readonly CatalogSegmentItem[]): StaffDataView[] {
  return lenses.map((lens) => ({
    id: lens.id,
    label: lens.label,
    href: lens.href,
    ...(lens.badge !== undefined ? { count: lens.badge } : {}),
  }));
}

export const SALE_SETTLEMENT_FILTER_OPTIONS = SALE_SETTLEMENT_FILTERS.map((value) => ({
  value,
  label: SALE_SETTLEMENT_LABELS[value],
}));

export const SALE_DELIVERY_FILTERS = [
  { value: "online", label: deliveryModeShortLabel("online") },
  { value: "onsite", label: deliveryModeShortLabel("onsite") },
  { value: "hybrid", label: deliveryModeShortLabel("hybrid") },
] as const;

/** The failed list's title; the kit's Try again button follows it. The detail goes to the log. */
export const SALES_LOAD_ERROR_TITLE = "We couldn't load the sales.";

/** Under the failed-list title when filters are set: Try again reloads with the same query. The detail goes to the log. */
export const SALES_LOAD_ERROR_FILTERS_KEPT = "Your filters are kept.";

/** What a card says when the summary could not be read, instead of a zero. */
const SUMMARY_UNAVAILABLE = "Couldn't load";

/**
 * The ATG attention items, only for staff who may act on them (`read` is null for everyone else).
 * One sale links to its ATG tab; several link to the list of exactly those sales. When the counts
 * could not be read, one quiet line says so rather than showing nothing.
 */
function atgAttentionItems(
  search: SalesListSearch,
  read: AtgAttentionRead | null,
): AttentionStripItem[] {
  if (!read) return [];
  if (read.status === "unavailable") {
    return [
      {
        id: "atg-unavailable",
        count: 0,
        label: "Couldn't load ATG items",
        href: "",
        unavailable: true,
      },
    ];
  }
  const listHref = (kind: AtgAttentionKind) =>
    salesListHref(search, {
      [ATG_ATTENTION_PARAM]: kind,
      lens: null,
      lifecycle: null,
      status: null,
      settlement: null,
      needsSetup: null,
    });
  return waitingAtgAttention(read.attention).map(({ kind, count, saleIds }) => ({
    id: `atg-${kind}`,
    count,
    label: atgAttentionLabel(kind, count),
    href: atgAttentionHref(kind, saleIds, listHref),
    actionLabel: ATG_ATTENTION_COPY[kind].action,
    tone: "warning" as const,
  }));
}

/** The setup reasons; a summary from an API that predates them reads as none. */
function draftSetupOf(summary: AdminSalesListSummary): AdminSalesListSummary["draftSetup"] {
  return summary.draftSetup ?? { noLotsCount: 0, noVenueCount: 0, saleId: null };
}

/**
 * What is missing, in words (the strip shows the count before it), when every draft that needs
 * setting up lacks the same thing; the general line otherwise.
 */
function setupLabel(summary: AdminSalesListSummary): string {
  const count = summary.draftNeedsSetupCount;
  const { noLotsCount, noVenueCount } = draftSetupOf(summary);
  const one = count === 1;
  const sales = `draft ${one ? "sale" : "sales"}`;
  if (noVenueCount === 0 && noLotsCount > 0) return `${sales} ${one ? "has" : "have"} no lots yet`;
  if (noLotsCount === 0 && noVenueCount > 0) return `${sales} ${one ? "has" : "have"} no venue`;
  return `${sales} ${one ? "needs" : "need"} setup`;
}

/**
 * The draft sales that need setting up: one sale links to its setup, several to their list. Staff
 * who may read sales but not edit lots cannot open a setup page, so they get the list too.
 */
function setupAttentionItem(
  search: SalesListSearch,
  summary: AdminSalesListSummary | null,
  canSetUp: boolean,
): AttentionStripItem {
  if (!summary) {
    return {
      id: "setup-unavailable",
      count: 0,
      label: "Couldn't load the draft sales that need setup",
      href: "",
      unavailable: true,
    };
  }
  const { saleId } = draftSetupOf(summary);
  return {
    id: "setup",
    // The same number as the Drafts card's hint: test sales left out.
    count: summary.draftNeedsSetupCount,
    label: setupLabel(summary),
    href:
      canSetUp && summary.draftNeedsSetupCount === 1 && saleId
        ? adminSaleSetupHref(saleId)
        : tabHref(search, "drafts", { needsSetup: "1" }),
    actionLabel: "Finish setup",
    tone: "warning",
  };
}

/**
 * Work waiting on the sales desk, each linking to the view that holds it. `canSetUp` is whether
 * the viewer may open a sale's setup page.
 */
export function salesAttention(
  search: SalesListSearch,
  summary: AdminSalesListSummary | null,
  atg: AtgAttentionRead | null = null,
  canSetUp = false,
): AttentionStripItem[] {
  return [...atgAttentionItems(search, atg), setupAttentionItem(search, summary, canSetUp)];
}

/** Money from the API's decimal string to the pence the kit formats; unreadable reads as zero. */
function poundsToPence(amount: string): number {
  try {
    return Number(parseMoneyToMinorUnits(amount));
  } catch {
    return 0;
  }
}

/** A hint only when there is something to say, so a cell with nothing to qualify stays quiet. */
function withHint(item: MetricCellItem, hint: string | null): MetricCellItem {
  return hint ? { ...item, hint } : item;
}

/** "4 on ATG"; none at zero. */
function onAtgHint(atgCount: number): string | null {
  return atgCount > 0 ? `${formatStaffNumber(atgCount)} on ATG` : null;
}

/** "1 needs setup", "2 need setup"; none at zero. */
function needsSetupHint(drafts: number): string | null {
  if (drafts === 0) return null;
  return `${formatStaffNumber(drafts)} ${drafts === 1 ? "needs" : "need"} setup`;
}

/**
 * One card: its figure and hint from the summary, or the kit's dash with "Couldn't load" when the
 * summary could not be read, so a failure never reads as a zero.
 */
function summaryCell(
  base: Omit<MetricCellItem, "value">,
  summary: AdminSalesListSummary | null,
  read: (summary: AdminSalesListSummary) => { value: string; hint: string | null },
): MetricCellItem {
  if (!summary) return { ...base, value: null, emptyText: SUMMARY_UNAVAILABLE };
  const { value, hint } = read(summary);
  return withHint({ ...base, value }, hint);
}

/**
 * What the sales are now, from the sales summary: the sales that are live, upcoming and in draft
 * (a sale that runs on ATG is counted by what ATG reports), and the hammer of the last 12 months.
 * Each count links to the tab that lists the same sales.
 */
export function salesMetrics(
  search: SalesListSearch,
  summary: AdminSalesListSummary | null,
): MetricCellItem[] {
  return [
    summaryCell(
      {
        id: "live",
        label: "Live",
        href: tabHref(search, "live"),
      },
      summary,
      (read) => ({
        value: formatStaffNumber(read.activeCount),
        hint: onAtgHint(read.atgActiveCount),
      }),
    ),
    summaryCell(
      {
        id: "upcoming",
        label: "Upcoming",
        href: tabHref(search, "upcoming"),
      },
      summary,
      (read) => ({
        value: formatStaffNumber(read.upcomingCount),
        hint: onAtgHint(read.atgUpcomingCount),
      }),
    ),
    summaryCell(
      {
        id: "draft",
        label: "Drafts",
        href: tabHref(search, "drafts"),
      },
      summary,
      (read) => ({
        value: formatStaffNumber(read.draftCount),
        hint: needsSetupHint(read.draftNeedsSetupCount),
      }),
    ),
    summaryCell({ id: "hammer", label: "Hammer, last 12 months" }, summary, (read) => {
      const atgHammer = poundsToPence(read.atgHammerValue);
      return {
        value: formatStaffMoney(poundsToPence(read.totalHammerValue)),
        hint: atgHammer > 0 ? `incl. ${formatStaffMoney(atgHammer)} on ATG` : null,
      };
    }),
  ];
}

/**
 * The filters in force beyond the view tab, as chips, the search included so a no-results list
 * names what it looked for. The sort shows in the column headers, so it does not repeat as a chip.
 */
export function salesFilterChips(chips: readonly CatalogActiveFilterChip[]) {
  return chips
    .filter((chip) => chip.id !== "sort")
    .map((chip) => ({ id: chip.id, label: chip.label, clearHref: chip.clearHref }));
}

/** The table's sort: the column and direction the URL names, or the order the tab opens in. */
export function salesSortState(sort: string | undefined, lens: SaleLensId) {
  return saleSortColumnOf(isSaleListSortKey(sort) ? sort : SALE_LENS_DEFAULT_SORT[lens]);
}

/**
 * The list URL for a column sort. A tab's own order needs no `sort` in the URL; a column the
 * server cannot sort keeps the order as it is.
 */
export function salesSortHref(
  current: SalesListSearch,
  sort: { columnId: string; direction: "asc" | "desc" },
  lens: SaleLensId,
): string {
  const key = saleSortKeyOf(sort.columnId, sort.direction);
  if (!key) return salesListHref(current, {});
  return salesListHref(current, { sort: key === SALE_LENS_DEFAULT_SORT[lens] ? null : key });
}

/** "1–50 of 312 sales", or "1–50 sales" while the total is not known. */
export function salesRangeSummary(offset: number, shown: number, total: number | undefined) {
  const range = `${formatStaffNumber(offset + 1)}–${formatStaffNumber(offset + shown)}`;
  if (total === undefined) return `${range} sales`;
  return `${range} of ${formatStaffNumber(total)} ${total === 1 ? "sale" : "sales"}`;
}

/** What an empty tab says: its own words, and what to offer next. */
export type SalesEmptyCopy = {
  title: string;
  /** A sentence under the title; the Live tab adds the next start after it. */
  description?: string;
  /** When the next sale starts (Live tab only); the screen formats it in the viewer's zone. */
  nextStartsAt?: string;
  /** Offer New sale here (for staff who may create one). */
  offersNewSale: boolean;
};

const EMPTY_TAB_COPY: Record<SaleLensId, Omit<SalesEmptyCopy, "nextStartsAt">> = {
  all: {
    title: "No sales yet",
    description: "Create a sale to group lots for a session or a season.",
    offersNewSale: true,
  },
  drafts: { title: "No drafts.", offersNewSale: false },
  upcoming: { title: "Nothing scheduled yet.", offersNewSale: true },
  live: { title: "No sale is live right now.", offersNewSale: false },
  ended: { title: "No sale has ended yet.", offersNewSale: false },
  cancelled: { title: "No cancelled sales.", offersNewSale: false },
};

/** The empty state of a tab. Live names the next start when there is one. */
export function salesEmptyCopy(lens: SaleLensId, nextSaleStartsAt?: string | null): SalesEmptyCopy {
  const copy = EMPTY_TAB_COPY[lens];
  return lens === "live" && nextSaleStartsAt ? { ...copy, nextStartsAt: nextSaleStartsAt } : copy;
}
