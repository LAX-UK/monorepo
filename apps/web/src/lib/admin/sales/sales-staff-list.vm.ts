import { buildListHref } from "@/lib/admin/admin-list-params";
import { adminSaleEditHref, adminSaleHref } from "@/lib/admin/catalog-route-helpers";
import type { AdminSaleBoardRow } from "@/lib/admin/catalog/sale-table-row";
import type { CatalogActiveFilterChip, CatalogSegmentItem } from "@/lib/admin/catalog/types";
import { panelParamRedirect } from "@/lib/admin/list-record";
export { lotCountLabel } from "@/lib/admin/sales/sale-state-line";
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
import { type SaleStaffStateFacts, saleStaffState } from "@auction/domain";
import {
  type AttentionStripItem,
  type Metric,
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
  /** ATG owns the sale, so publish, cancel and delete are disabled here as on the server. */
  sellingOnAtg?: boolean;
};

export type SalesStaffRowContext = {
  now: Date;
  /** The department a sale's category names, when known. */
  departmentOf?: (categoryId: string) => string | undefined;
};

/** Facts for a row the API sent none for: the sale as LAX stores it. */
function storedFacts(row: AdminSaleBoardRow): SaleStaffStateFacts {
  return {
    status: row.status,
    startTime: row.startTimeIso,
    endTime: row.endTimeIso ?? row.startTimeIso,
    atgSyncEnabled: true,
  };
}

export function toSalesStaffRows(
  rows: readonly AdminSaleBoardRow[],
  context: SalesStaffRowContext,
): SalesStaffRow[] {
  const { now } = context;
  return rows.map((row) => {
    const delivery = deliveryModeShortLabel(row.deliveryMode);
    const facts = row.staff?.state ?? storedFacts(row);
    const state = saleStaffState(facts, now);
    const department = row.categoryId ? context.departmentOf?.(row.categoryId) : undefined;
    return {
      ...(row.isTest ? { isTest: true } : {}),
      ...(facts.sellingPlatform === "atg" ? { sellingOnAtg: true } : {}),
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
  { value: "online", label: "Online" },
  { value: "onsite", label: "Onsite" },
] as const;

/** Work waiting on the sales desk, each linking to the view that holds it. */
export function salesAttention(
  search: SalesListSearch,
  summary: AdminSalesListSummary,
): AttentionStripItem[] {
  const setup = summary.lensCounts.setup;
  return [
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

/** Headline numbers across every sale, from the sales summary. */
export function salesMetrics(summary: AdminSalesListSummary): Metric[] {
  const hammer = Number.parseFloat(summary.totalHammerValue);
  return [
    { id: "live", label: "Live", value: count.format(summary.activeCount) },
    { id: "upcoming", label: "Upcoming", value: count.format(summary.upcomingCount) },
    { id: "draft", label: "Drafts", value: count.format(summary.draftCount) },
    {
      id: "hammer",
      label: "Hammer total",
      value: formatStaffMoney(Math.round((Number.isFinite(hammer) ? hammer : 0) * 100)),
    },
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
