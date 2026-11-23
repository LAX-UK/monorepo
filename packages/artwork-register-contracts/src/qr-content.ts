import { isObjectStockCode } from "./object-stock-code.js";
import { formatEditionIdentifier, parsePrintSku } from "./print-sku.js";
import { isStockCode } from "./stock-code.js";

/**
 * What a LAX QR code holds (owners' rules 3 and 6): the identifier only, never a URL.
 *
 * - A stock code label (frame back, inventory tag, packing checklist, storage documents) holds the
 *   stock number alone: `LAX-ORI-MP-GAC-26-0037`.
 * - An edition label holds the SKU and the edition identifier: `<SKU> | ED 07/25`.
 *
 * The builders accept only values in a LAX code shape, so free text (and so any URL) can never
 * reach a QR code through them; they return null instead.
 */

/** The separator between the SKU and the edition identifier. */
export const EDITION_QR_SEPARATOR = " | ";

/** The QR content for a stock code (original, print group or Bid item), or null when not one. */
export function stockCodeQrContent(stockCode: string): string | null {
  return isStockCode(stockCode) || isObjectStockCode(stockCode) ? stockCode : null;
}

/**
 * The QR content for one edition: `<SKU> | ED ##/TOTAL`, for example
 * `LAX-PRT-MP-GAC-26-0037-A3-COT-FRB-ART | ED 07/25`. Null when the SKU is not a print SKU or the
 * number does not fit the run. Runs over 99 use `formatEditionIdentifier`'s assumed default
 * pending owner answer (design 9.10).
 */
export function editionQrContent(
  sku: string,
  editionNumber: number,
  runSize: number,
): string | null {
  if (!parsePrintSku(sku)) return null;
  const label = formatEditionIdentifier(editionNumber, runSize);
  return label === null ? null : `${sku}${EDITION_QR_SEPARATOR}${label}`;
}

/** A scheme (`https://`), `www.`, or a host name with a dot (`lax.art/…`). */
const URL_LIKE = /[a-z][a-z0-9+.-]*:\/\/|\bwww\.|\b[a-z0-9-]+\.[a-z]{2,}\b/i;

/** True when a value could be read as a link. LAX QR content never is. */
export function looksLikeUrl(value: string): boolean {
  return URL_LIKE.test(value);
}
