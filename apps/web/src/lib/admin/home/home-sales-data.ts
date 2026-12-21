import type { AdminSaleReadinessRow } from "@/lib/data/http/admin-sale-readiness.schema";

/** A department with live or coming-up sales, and how many. */
export type HomeSalesDepartmentCount = { slug: string; count: number };

/**
 * What the Sales read answers: the rows to draw (the chosen department's, at most the limit), and
 * every live and coming-up sale counted in all and by department, so the filter's chips and counts
 * cover all of them and not only the rows drawn (H20).
 */
export type HomeSalesData = {
  rows: readonly AdminSaleReadinessRow[];
  total: number;
  /** How many of them are live now, whatever the department; "N more live sales" counts this. */
  live: number;
  departments: readonly HomeSalesDepartmentCount[];
};

/** What the Live now strip draws: the live sales it has rows for, and how many are live in all. */
export type HomeLiveStripData = {
  rows: readonly AdminSaleReadinessRow[];
  /** Every live sale, counted by the same read the rows come from (the 5-row cap never hides one). */
  liveSales: number;
};
