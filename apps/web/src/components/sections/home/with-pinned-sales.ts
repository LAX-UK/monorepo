import type { SaleListRow } from "@/lib/sale-list-row";

/**
 * The scheduled or live sales read for the home page, plus any pinned sale the read missed (it
 * came past the first 12). A pinned sale already in the read is not added again.
 */
export function withPinnedSales(
  sales: readonly SaleListRow[],
  pinned: readonly SaleListRow[],
): SaleListRow[] {
  const seen = new Set(sales.map((row) => row.sale.id));
  return [...sales, ...pinned.filter((row) => !seen.has(row.sale.id))];
}
