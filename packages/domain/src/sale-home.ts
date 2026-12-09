import { SALE_FEATURED_LOTS_MAX, SALE_HOME_PINS_MAX, type SaleStatus } from "@auction/types";

/** Only a sale people can see can lead the home page. */
const PINNABLE_STATUSES: readonly SaleStatus[] = ["scheduled", "active", "ended"];

export function canPinToHome(status: SaleStatus): boolean {
  return PINNABLE_STATUSES.includes(status);
}

export type FeaturedLotsRefusal =
  | { code: "too_many"; max: number }
  | { code: "duplicate"; lotId: string }
  | { code: "not_in_sale"; lotId: string };

/** Featured lots must be distinct, at most twelve, and belong to the sale. */
export function featuredLotsRefusal(
  lotIds: readonly string[],
  lotIdsInSale: ReadonlySet<string>,
): FeaturedLotsRefusal | null {
  if (lotIds.length > SALE_FEATURED_LOTS_MAX) {
    return { code: "too_many", max: SALE_FEATURED_LOTS_MAX };
  }
  const seen = new Set<string>();
  for (const lotId of lotIds) {
    if (seen.has(lotId)) return { code: "duplicate", lotId };
    seen.add(lotId);
    if (!lotIdsInSale.has(lotId)) return { code: "not_in_sale", lotId };
  }
  return null;
}

/** A change to a sale's ordered featured lots. */
export type FeaturedLotsChange =
  | { kind: "replace"; lotIds: readonly string[] }
  | { kind: "add"; lotId: string }
  | { kind: "remove"; lotId: string };

export type FeaturedLotsOutcome =
  | { ok: true; lotIds: string[] }
  | { ok: false; refusal: FeaturedLotsRefusal };

/**
 * The featured list after a change, or why it is refused. "replace" checks every id.
 * "add" checks only the lot it adds (in the sale, room under the cap); entries already stored
 * are kept, stale ones included, and count toward the cap. Adding a lot already featured changes
 * nothing. "remove" never refuses.
 */
export function featuredLotsChange(
  current: readonly string[],
  change: FeaturedLotsChange,
  lotIdsInSale: ReadonlySet<string>,
): FeaturedLotsOutcome {
  switch (change.kind) {
    case "replace": {
      const refusal = featuredLotsRefusal(change.lotIds, lotIdsInSale);
      return refusal ? { ok: false, refusal } : { ok: true, lotIds: [...change.lotIds] };
    }
    case "add": {
      if (current.includes(change.lotId)) return { ok: true, lotIds: [...current] };
      if (!lotIdsInSale.has(change.lotId)) {
        return { ok: false, refusal: { code: "not_in_sale", lotId: change.lotId } };
      }
      if (current.length >= SALE_FEATURED_LOTS_MAX) {
        return { ok: false, refusal: { code: "too_many", max: SALE_FEATURED_LOTS_MAX } };
      }
      return { ok: true, lotIds: [...current, change.lotId] };
    }
    case "remove":
      return { ok: true, lotIds: current.filter((id) => id !== change.lotId) };
  }
}

export type HomePinsRefusal =
  | { code: "too_many"; max: number }
  | { code: "duplicate"; saleId: string }
  | { code: "not_pinnable"; saleId: string };

/** The ordered pins for the home page: at most three, each once, each a visible sale. */
export function homePinsRefusal(
  saleIds: readonly string[],
  statusOf: (saleId: string) => SaleStatus | undefined,
): HomePinsRefusal | null {
  if (saleIds.length > SALE_HOME_PINS_MAX) return { code: "too_many", max: SALE_HOME_PINS_MAX };
  const seen = new Set<string>();
  for (const saleId of saleIds) {
    if (seen.has(saleId)) return { code: "duplicate", saleId };
    seen.add(saleId);
    const status = statusOf(saleId);
    if (status === undefined || !canPinToHome(status)) return { code: "not_pinnable", saleId };
  }
  return null;
}
