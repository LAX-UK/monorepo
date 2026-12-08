/**
 * True for a lot tagged with the state of the ATG-run sale it belongs to: bidding is elsewhere.
 * The one place that reads the tag; it imports nothing, so client components may use it freely.
 */
export function isAtgRunLot(lot: { atgSaleState?: unknown }): boolean {
  return lot.atgSaleState !== undefined;
}

/**
 * A lot of an ATG-run sale that is live there. It stays a draft on LAX (bidding is on LAX
 * Auctions) and is shown, with ATG's state on its card, wherever an open lot may be.
 */
export function isLiveAtgDraftLot(lot: { status: string; atgSaleState?: unknown }): boolean {
  return lot.status === "draft" && lot.atgSaleState === "live";
}
