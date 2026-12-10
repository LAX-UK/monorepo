import { buildListHref } from "@/lib/admin/admin-list-params";
import { adminSaleEditHref, adminSaleHref } from "@/lib/admin/catalog-route-helpers";
import type { AdminSaleBoardRow } from "@/lib/admin/catalog/sale-table-row";
import type { CatalogActiveFilterChip, CatalogSegmentItem } from "@/lib/admin/catalog/types";
import { panelParamRedirect } from "@/lib/admin/list-record";
export { lotCountLabel } from "@/lib/admin/sales/sale-state-line";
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
import { SALE_FORMAT_WORDS } from "@auction/domain/sale-words";
import {
  type AttentionStripItem,
  type MetricCellItem,
  type DataView as StaffDataView,
  type StatusPresentation,
  formatStaffMoney,
} from "@auction/staff-ui";
import type { SaleStatus } from "@auction/types";
import { isSaleroomDeliveryMode } from "@auction/validators";

export const SALES_LIST_PATH = "/admin/sales";

export type SalesListSearch = Record<string, string | string[] | undefined>;

const count = new Intl.NumberFormat("en-GB");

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
    return {
      ...(row.isTest ? { isTest: true } : {}),
      ...(atg ? { atg } : {}),
      id: row.saleId,
      title: row.title,
      coverImageUrl: row.coverImageUrl,
      statusCode: row.status,
      status: staffSaleStateStatus(state),
      delivery,
      saleroom: isSaleroomDeliveryMode(row.deliveryMode),
      lotCount: row.lotCount,
      line: saleStateLine({
        state,
        facts,
        now,
        delivery,
        lotCount: row.lotCount,
        department,
        distribution: row.atgDistribution,
      }),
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

/** The lifecycle lenses as view tabs, each with its count. */
export function salesViews(lenses: readonly CatalogSegmentItem[]): StaffDataView[] {
  return lenses.map((lens) => ({
    id: lens.id,
    label: lens.label,
    href: lens.href,
    ...(lens.badge !== undefined ? { count: lens.badge } : {}),
  }));
}

export const SALE_DELIVERY_FILTERS = [
  { value: "online", label: SALE_FORMAT_WORDS.online.staff },
  { value: "onsite", label: SALE_FORMAT_WORDS.onsite.staff },
] as const;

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

/** Work waiting on the sales desk, each linking to the view that holds it. */
export function salesAttention(
  search: SalesListSearch,
  summary: AdminSalesListSummary,
  atg: AtgAttentionRead | null = null,
): AttentionStripItem[] {
  // The same number as the Drafts card's hint: test sales left out.
  const setup = summary.draftNeedsSetupCount;
  return [
    ...atgAttentionItems(search, atg),
    {
      id: "setup",
      count: setup,
      label: setup === 1 ? "draft sale needs setting up" : "draft sales need setting up",
      href: salesListHref(search, { lens: "setup", lifecycle: null, status: "draft" }),
      actionLabel: "Finish setup",
      tone: "warning",
    },
  ];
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
  return atgCount > 0 ? `${count.format(atgCount)} on ATG` : null;
}

/** "1 needs setup", "2 need setup"; none at zero. */
function needsSetupHint(drafts: number): string | null {
  if (drafts === 0) return null;
  return `${count.format(drafts)} ${drafts === 1 ? "needs" : "need"} setup`;
}

/**
 * What the sales are now, from the sales summary: the sales that are live, upcoming and in draft
 * (a sale that runs on ATG is counted by what ATG reports), and the hammer of the last 12 months.
 * Each count links to the tab that lists the same sales.
 */
export function salesMetrics(
  search: SalesListSearch,
  summary: AdminSalesListSummary,
): MetricCellItem[] {
  const atgHammer = poundsToPence(summary.atgHammerValue);
  return [
    withHint(
      {
        id: "live",
        label: "Live",
        value: count.format(summary.activeCount),
        href: salesListHref(search, { lens: "live", lifecycle: "live", status: null }),
      },
      onAtgHint(summary.atgActiveCount),
    ),
    withHint(
      {
        id: "upcoming",
        label: "Upcoming",
        value: count.format(summary.upcomingCount),
        href: salesListHref(search, { lens: "upcoming", lifecycle: "upcoming", status: null }),
      },
      onAtgHint(summary.atgUpcomingCount),
    ),
    withHint(
      {
        id: "draft",
        label: "Drafts",
        value: count.format(summary.draftCount),
        href: salesListHref(search, { lens: null, lifecycle: null, status: "draft" }),
      },
      needsSetupHint(summary.draftNeedsSetupCount),
    ),
    withHint(
      {
        id: "hammer",
        label: "Hammer, last 12 months",
        value: formatStaffMoney(poundsToPence(summary.totalHammerValue)),
      },
      atgHammer > 0 ? `incl. ${formatStaffMoney(atgHammer)} on ATG` : null,
    ),
  ];
}

/**
 * The filters in force beyond the view tab, as chips, the search included so a no-results list
 * names what it looked for. The sort shows in the column headers and the lifecycle in the tabs,
 * so neither repeats as a chip.
 */
export function salesFilterChips(chips: readonly CatalogActiveFilterChip[]) {
  return chips
    .filter((chip) => !["sort", "lens", "lifecycle"].includes(chip.id))
    .map((chip) => ({ id: chip.id, label: chip.label, clearHref: chip.clearHref }));
}

/** The server's default order: newest sales first. */
export const SALES_DEFAULT_SORT = { columnId: "added", direction: "desc" as const };

/** Column sort to the server's keys: newest first (the default), or starting soonest. */
export function salesSortHref(
  current: SalesListSearch,
  sort: { columnId: string; direction: "asc" | "desc" },
): string {
  if (sort.columnId === "starts") return salesListHref(current, { sort: "startAsc" });
  return salesListHref(current, { sort: null });
}

export function salesSortState(sort: string | undefined) {
  return sort === "startAsc"
    ? { columnId: "starts", direction: "asc" as const }
    : SALES_DEFAULT_SORT;
}

/** "1–50 of 312 sales", or "1–50 sales" while the total is not known. */
export function salesRangeSummary(offset: number, shown: number, total: number | undefined) {
  const range = `${count.format(offset + 1)}–${count.format(offset + shown)}`;
  if (total === undefined) return `${range} sales`;
  return `${range} of ${count.format(total)} ${total === 1 ? "sale" : "sales"}`;
}
