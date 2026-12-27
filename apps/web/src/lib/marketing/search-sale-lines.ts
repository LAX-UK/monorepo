import { formatSaleDateRange } from "@/lib/format-auction-date";
import type { Lot, Sale } from "@auction/types";

/** What a search result says about the sale its lot is in. */
export type SearchSaleLine = { title: string; date: string };

type SaleShellRead = (saleId: string) => Promise<{ sale: Sale } | null>;

/**
 * The sale line for each sale the results come from, by sale id: the sale's title and its dates.
 * A sale that cannot be read, or has no title, gets no line, so its cards stay as they were;
 * `null` when no lot has a sale line at all.
 */
export async function loadSearchSaleLines(
  lots: readonly Pick<Lot, "saleId">[],
  readShell: SaleShellRead,
): Promise<Record<string, SearchSaleLine> | null> {
  const saleIds = [...new Set(lots.map((lot) => lot.saleId).filter((id): id is string => !!id))];
  if (saleIds.length === 0) return null;
  const shells = await Promise.all(saleIds.map((id) => readShell(id).catch(() => null)));
  const lines: Record<string, SearchSaleLine> = {};
  shells.forEach((shell, index) => {
    const id = saleIds[index];
    if (id && shell?.sale.title) {
      lines[id] = { title: shell.sale.title, date: formatSaleDateRange(shell.sale) };
    }
  });
  return Object.keys(lines).length > 0 ? lines : null;
}
