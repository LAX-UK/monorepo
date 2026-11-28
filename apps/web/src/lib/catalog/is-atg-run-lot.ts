/**
 * True for a lot tagged with the state of the ATG-run sale it belongs to: bidding is elsewhere.
 * The one place that reads the tag; it imports nothing, so client components may use it freely.
 */
export function isAtgRunLot(lot: { atgSaleState?: unknown }): boolean {
  return lot.atgSaleState !== undefined;
}
