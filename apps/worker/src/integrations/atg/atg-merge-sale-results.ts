import { ATG_NOT_SOLD_LOT_STATUS_CODE, ATG_SOLD_LOT_STATUS_CODE } from "@auction/types";
import type { AtgRemoteLot, AtgSaleResult } from "./atg-gateway.js";

const SOLD_STATUS = "sold";
const NOT_SOLD_STATUS = "notsold";

function resultStatus(result: AtgSaleResult): string {
  return (result.lotStatus ?? "").replace(/[\s_-]/g, "").toLowerCase();
}

function isSoldResult(result: AtgSaleResult): boolean {
  return resultStatus(result) === SOLD_STATUS;
}

function isNotSoldResult(result: AtgSaleResult): boolean {
  return resultStatus(result) === NOT_SOLD_STATUS;
}

const SOLD_CODE = Number(ATG_SOLD_LOT_STATUS_CODE);
const NOT_SOLD_CODE = Number(ATG_NOT_SOLD_LOT_STATUS_CODE);
/** Lot list statuses that mean the lot is still open (waiting or offered, or not yet known). */
const OPEN_CODES = new Set([0, 1]);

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
 * results already carry the outcome. A lot is sold when either source says so, and a lot the
 * results report sold also gets the sold status code so the status never contradicts the flag.
 * A results "not sold" ends a lot the list still shows open, but never un-sells or downgrades a
 * lot the list reports sold. Hammer price comes only from a sold lot (ATG's results carry the top
 * bid as the hammer on not-sold lots); bid count comes from the results when present. A results
 * row with any other status changes nothing but the bid count. Results for unknown lots are ignored.
 */
export function mergeSaleResults(
  lots: readonly AtgRemoteLot[],
  results: readonly AtgSaleResult[],
): AtgRemoteLot[] {
  const matched = matchResults(lots, results);
  return lots.map((lot) => {
    const result = matched.get(lot.atgLotId);
    if (!result) return lot;
    const listSold = lot.sold === true || lot.status === SOLD_CODE;
    const resultSold = isSoldResult(result);
    let status = lot.status;
    if (resultSold) {
      status = SOLD_CODE;
    } else if (isNotSoldResult(result) && !listSold && (status == null || OPEN_CODES.has(status))) {
      status = NOT_SOLD_CODE;
    }
    return {
      ...lot,
      status,
      sold: listSold || resultSold ? true : lot.sold,
      hammerPrice: resultSold ? (result.hammerPrice ?? lot.hammerPrice) : lot.hammerPrice,
      numberOfBids: result.numberOfBids ?? lot.numberOfBids,
    };
  });
}
