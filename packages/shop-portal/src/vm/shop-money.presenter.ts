import { formatGbpWhole } from "@auction/ui/lib/money";

const GBP = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });

/** "£850.00": baskets, checkout, orders and invoices always show the pence. */
export function formatGbpPence(pence: number): string {
  return GBP.format(pence / 100);
}

/**
 * "£340" on browsing and display pages (cards, the home page, the edition page), where pence add
 * noise. Basket, checkout, orders and invoices keep the pence. A price that is not a whole number
 * of pounds keeps its pence ("£99.50"), so nothing is rounded away. The rule lives in the kit's
 * `formatGbpWhole`, so Shop, Bid and lax.art never drift.
 */
export function formatGbpPenceForDisplay(pence: number): string {
  return formatGbpWhole(pence);
}
