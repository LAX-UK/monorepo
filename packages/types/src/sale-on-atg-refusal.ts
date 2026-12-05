/**
 * Why LAX will not publish, cancel or delete a sale that ATG owns, in one sentence per state the
 * sale can be in. The staff menus show it under the disabled actions and the API returns it when
 * it refuses one, so staff read the same words in both places.
 */
export const SALE_ON_ATG_REFUSAL_KINDS = [
  "upcoming",
  "live",
  "bidding_closed",
  "changed",
  "not_found",
  "ended",
] as const;

export type SaleOnAtgRefusalKind = (typeof SALE_ON_ATG_REFUSAL_KINDS)[number];

const SALE_ON_ATG_REFUSAL: Record<SaleOnAtgRefusalKind, string> = {
  upcoming: "This sale is published on ATG. Close the ATG auction first.",
  live: "Bidding is open on ATG. Close the ATG auction first.",
  bidding_closed: "Bidding has finished on ATG. Close the ATG auction first.",
  changed: "ATG no longer shows this auction as published. Check it on ATG, then close it here.",
  not_found: "ATG no longer has this auction. Check it on ATG, then close it here.",
  ended: "Lots in this sale sold on ATG, so it stays as it is. Settle it by hand.",
};

export function saleOnAtgRefusal(kind: SaleOnAtgRefusalKind): string {
  return SALE_ON_ATG_REFUSAL[kind];
}
