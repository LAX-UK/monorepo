import { atgSalePhase } from "@/lib/catalog/atg-catalog-display";
import type { SaleListRow } from "@/lib/sale-list-row";
import { SALE_PLATFORM_WORDS } from "@auction/domain/sale-words";

/** The row's words and where its link goes. The link is the platform's address, as on the sale panel. */
export type AtgBidsPointerVm = {
  /** The words before the link ("Bids in sales on ATG are on "). */
  lead: string;
  /** The link's text: the platform's address. */
  linkText: string;
  href: string;
};

/**
 * Whether a published ATG sale still has bids to find at ATG: before its start, live, past its
 * end with lots still open, or finished (every lot ended, sale not yet closed by staff), when
 * winners are still pointed to ATG. Only a sale staff have closed no longer counts.
 */
export function hasOpenAtgSale(rows: readonly SaleListRow[], now: Date): boolean {
  return rows.some(({ sale }) => {
    if (sale.sellingPlatform !== "atg") return false;
    const phase = atgSalePhase(sale, now);
    return phase === "before" || phase === "live" || phase === "closing" || phase === "finished";
  });
}

/**
 * The My bids pointer to the partner site, or null when no ATG sale is open. Bids in those sales
 * are not listed on My bids, so the row says where they are.
 */
export function buildAtgBidsPointer(
  rows: readonly SaleListRow[] | null,
  href: string,
  now: Date = new Date(),
): AtgBidsPointerVm | null {
  if (!rows || !hasOpenAtgSale(rows, now)) return null;
  const words = SALE_PLATFORM_WORDS.atg;
  return { lead: words.bidsPointerLead, linkText: words.host, href };
}
