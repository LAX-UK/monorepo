/**
 * True for a lot tagged with the state of the ATG-run sale it belongs to: bidding is elsewhere.
 * The one place that reads the tag; it imports nothing, so client components may use it freely.
 */
export function isAtgRunLot(lot: { atgSaleState?: unknown }): boolean {
  return lot.atgSaleState !== undefined;
}

/**
 * Whether a lot grid leaves out the Watch heart of a lot run on ATG: bidding on it has closed, or
 * the viewer may not take part (staff). A lot LAX runs follows each surface's own rule.
 */
export function atgHeartWithheld(
  lot: { external: boolean | undefined; closed: boolean | undefined },
  mayTakePart: boolean | null | undefined,
): boolean {
  return lot.external === true && (lot.closed === true || mayTakePart === false);
}
