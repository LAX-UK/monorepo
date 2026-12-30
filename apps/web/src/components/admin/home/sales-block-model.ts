import type { HomeSalesData } from "@/lib/admin/home/home-sales-data";
import type { AdminSaleReadinessRow } from "@/lib/data/http/admin-sale-readiness.schema";
import { formatStaffDate } from "@auction/staff-ui";
import type { ProgressListRowProps } from "@auction/staff-ui";
import { departmentLabel } from "./home-format";
import { formatDateAndTime, formatDaysAway } from "./work-sections-shared";

export const NEW_SALE_HREF = "/admin/sales/new";
export const ALL_SALES_HREF = "/admin/sales";
export const ALL_DEPARTMENTS = "all";

/** Live sales first, then the ones opening soonest; the API's own order breaks any remaining tie. */
export function orderSales(rows: readonly AdminSaleReadinessRow[]): AdminSaleReadinessRow[] {
  const rank = (row: AdminSaleReadinessRow) => (row.live ? 0 : 1);
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => rank(a.row) - rank(b.row) || a.index - b.index)
    .map(({ row }) => row);
}

const NBSP = "\u00a0";

/**
 * Where the sale is in time, worded for the row: "Opens Thu 24 Dec, 10:00 GMT · In 3 days" before
 * it opens, "Closes Mon 21 Dec" while it runs (the row's badge already says Live). "In 3 days" does not break across lines, so
 * on a phone it stays whole on the date line.
 */
export function saleDates(row: AdminSaleReadinessRow, now: Date): string {
  if (row.live) {
    return row.closesAt ? `Closes ${formatStaffDate(row.closesAt, now)}` : "Live now";
  }
  if (!row.startTime) return "Date to be set";
  const opens = `Opens ${formatDateAndTime(row.startTime, now)}`;
  if (row.daysToStart === null) return opens;
  return `${opens} · ${formatDaysAway(row.daysToStart).replaceAll(" ", NBSP)}`;
}

/** What is blocking a sale, in the words the design gives each reason; the tooltip lists them. */
export function blockerReasons(row: AdminSaleReadinessRow, now: Date): string[] {
  const started = row.startTime !== null && Date.parse(row.startTime) <= now.getTime();
  return row.blockers.map((blocker) => {
    const n = blocker.count;
    if (n === undefined) return blocker.label;
    switch (blocker.id) {
      case "missing-photos":
        return `${n} ${n === 1 ? "lot" : "lots"} missing photos`;
      case "draft-lots":
        return started
          ? `${n} ${n === 1 ? "draft" : "drafts"} past their start`
          : `${n} draft ${n === 1 ? "lot" : "lots"}`;
      default:
        return blocker.label;
    }
  });
}

/** The first eight characters of a sale's ID, as the filter chips and the audit log show it. */
export function shortSaleId(saleId: string): string {
  return saleId.slice(0, 8);
}

/** One sale as a row of the Sales list. The caller adds the link component and the key. */
export function toSaleRow(
  row: AdminSaleReadinessRow,
  now: Date,
): Omit<ProgressListRowProps, "Link"> {
  const reasons = blockerReasons(row, now);
  const blocked = reasons.length > 0;
  return {
    href: row.href,
    title: row.title,
    department: departmentLabel(row.department),
    cover: row.coverUrl,
    dates: saleDates(row, now),
    progressLabel: `${row.lotsPublished} of ${row.lotsTotal} published`,
    value: row.lotsPublished,
    max: Math.max(row.lotsTotal, 1),
    progressTone: "neutral",
    status: row.live
      ? { tone: "live", label: "Live", live: true }
      : blocked
        ? {
            tone: "warning",
            label: `${reasons.length} ${reasons.length === 1 ? "blocker" : "blockers"}`,
          }
        : { tone: "success", label: "Ready" },
    blockers: row.live ? [] : reasons,
    tags: row.runsOn === "atg" ? ["On ATG"] : [],
    reference: { short: shortSaleId(row.saleId), full: row.saleId },
  };
}

export type DepartmentSegment = { slug: string; label: string; count: number };

/**
 * The filter's choices: All, then each department that has a sale, with its count. The counts are
 * the API's, over every live and coming-up sale, not over the rows drawn (H20).
 */
export function departmentSegments(
  data: Pick<HomeSalesData, "total" | "departments">,
): DepartmentSegment[] {
  const departments = data.departments
    .map(({ slug, count }) => ({ slug, label: departmentLabel(slug), count }))
    .sort((a, b) => a.label.localeCompare(b.label, "en-GB"));
  return [{ slug: ALL_DEPARTMENTS, label: "All", count: data.total }, ...departments];
}
