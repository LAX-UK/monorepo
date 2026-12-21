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
  departments: readonly HomeSalesDepartmentCount[];
};

/** What the Live now strip draws: the live sales it has rows for, and how many are live in all. */
export type HomeLiveStripData = {
  rows: readonly AdminSaleReadinessRow[];
  /** The summary's count of sales running now; null when the summary could not say. */
  liveSales: number | null;
};
