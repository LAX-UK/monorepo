import type { AdminSaleReadinessRow } from "@/lib/data/http/admin-sale-readiness.schema";
import { formatStaffDate } from "@auction/staff-ui";
import type { ProgressListRowProps } from "@auction/staff-ui";
import {
  SALES_ACCESS,
  type StaffRoles,
  normalizeStaffRoles,
  userHasAccessTo,
} from "@auction/types";
import { departmentLabel, formatDateAndTime, formatDaysAway } from "./work-sections-shared";

/** Whether the viewer may create sales: only then does the empty state tell them to, and offer it. */
export function canCreateSales(staffRoles: StaffRoles): boolean {
  return userHasAccessTo("staff", normalizeStaffRoles(staffRoles), SALES_ACCESS);
}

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
 * it opens, "Live · closes Mon 21 Dec" while it runs. "In 3 days" does not break across lines, so
 * on a phone it stays whole on the date line.
 */
export function saleDates(row: AdminSaleReadinessRow, now: Date): string {
  if (row.live) {
    return row.closesAt ? `Live · closes ${formatStaffDate(row.closesAt, now)}` : "Live now";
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
  };
}

export type DepartmentSegment = { slug: string; label: string; count: number };

/** The filter's choices: All, then each department that has a sale here, with its count. */
export function departmentSegments(rows: readonly AdminSaleReadinessRow[]): DepartmentSegment[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const slug = row.department ?? "";
    counts.set(slug, (counts.get(slug) ?? 0) + 1);
  }
  const departments = [...counts]
    .filter(([slug]) => slug !== "")
    .map(([slug, count]) => ({ slug, label: departmentLabel(slug), count }))
    .sort((a, b) => a.label.localeCompare(b.label, "en-GB"));
  return [{ slug: ALL_DEPARTMENTS, label: "All", count: rows.length }, ...departments];
}
