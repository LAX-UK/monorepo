import type { AtgRemoteLot, AtgSaleResult } from "./atg-gateway.js";

const SOLD_STATUS = "sold";

function isSoldResult(result: AtgSaleResult): boolean {
  return result.lotStatus?.trim().toLowerCase() === SOLD_STATUS;
}

/** The results row for each lot, matched by ATG lot id, else by lot number when that is unambiguous. */
function matchResults(
  lots: readonly AtgRemoteLot[],
  results: readonly AtgSaleResult[],
): Map<string, AtgSaleResult> {
  const matched = new Map<string, AtgSaleResult>();
  const lotIds = new Set(lots.map((lot) => lot.atgLotId));
  const byNumber = new Map<string, string[]>();
  for (const lot of lots) {
    if (lot.lotNumber == null) continue;
    byNumber.set(lot.lotNumber, [...(byNumber.get(lot.lotNumber) ?? []), lot.atgLotId]);
  }
  const noIdByNumber = new Map<string, AtgSaleResult[]>();
  for (const result of results) {
    if (result.atgLotId) {
      // A repeated row for one lot: a sold row wins.
      const earlier = matched.get(result.atgLotId);
      if (
        lotIds.has(result.atgLotId) &&
        (!earlier || (!isSoldResult(earlier) && isSoldResult(result)))
      ) {
        matched.set(result.atgLotId, result);
      }
    } else if (result.lotNumber != null) {
      noIdByNumber.set(result.lotNumber, [...(noIdByNumber.get(result.lotNumber) ?? []), result]);
    }
  }
  for (const [lotNumber, rows] of noIdByNumber) {
    const ids = byNumber.get(lotNumber);
    const [row] = rows;
    const [atgLotId] = ids ?? [];
    if (rows.length === 1 && row && ids?.length === 1 && atgLotId && !matched.has(atgLotId)) {
      matched.set(atgLotId, row);
    }
  }
  return matched;
}

/**
 * After an auction closes ATG's lot list can keep reporting every lot unsold while its sale
 * results already carry the outcome. A lot is sold when either source says so; hammer price and
 * bid count come from the results row when it has a value, else from the lot list. A results
 * "not sold" never un-sells a lot the lot list reports sold. Results for unknown lots are ignored.
 */
export function mergeSaleResults(
  lots: readonly AtgRemoteLot[],
  results: readonly AtgSaleResult[],
): AtgRemoteLot[] {
  const matched = matchResults(lots, results);
  return lots.map((lot) => {
    const result = matched.get(lot.atgLotId);
    if (!result) return lot;
    return {
      ...lot,
      sold: lot.sold === true || isSoldResult(result) ? true : lot.sold,
      hammerPrice: result.hammerPrice ?? lot.hammerPrice,
      numberOfBids: result.numberOfBids ?? lot.numberOfBids,
    };
  });
}
