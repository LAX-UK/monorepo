import { type ObjectCategoryCode, isObjectCategoryCode } from "./item-type.js";
import {
  STOCK_CODE_MAX_NUMBER,
  StockCodeError,
  formatStockCode,
  parseStockCode,
} from "./stock-code.js";

/**
 * The Bid item stock code: `LAX-OBJ-{CAT}-{MAKER}-{YY}-{NNNN}`, for example
 * `LAX-OBJ-WAT-GEN-26-0001`, for watches, jewellery and objects. A new convention, approved
 * 2026-11-23 (design 10.3 / 9.6).
 *
 * - `OBJ` takes the place of `ORI` / `PRT`. `CAT` (`WAT`, `JWL`, `OBJ`) takes the artist slot;
 *   `MAKER` takes the collection slot: a code from the LAX maker registry, or `GEN` when the item
 *   has none.
 * - YY is the registration year. The number runs per category and maker across years.
 * - LAX issues numbers; Zoho never does.
 *
 * The same shape as `parseStockCode` (kind `object`, category in the artist slot, maker in the
 * collection slot), so the register issues these codes with the same `issue()` and series lock
 * (Bid items, PR 5). These are the Bid item names for its parts.
 */

/** The maker segment used when an item has no `Maker_Code`. Never a registry code. */
export const GENERIC_MAKER_CODE = "GEN";

/** What LAX accepts as a maker code when it issues a new code: 2 to 4 capitals or digits. */
export const MAKER_CODE_PATTERN = /^[A-Z0-9]{2,4}$/;

export const OBJECT_STOCK_CODE_PATTERN = /^LAX-OBJ-(WAT|JWL|OBJ)-([A-Z0-9]{2,4})-(\d{2})-(\d{4})$/;

export type ObjectStockCodeParts = {
  category: ObjectCategoryCode;
  /** The maker registry code, or `GEN`. */
  maker: string;
  /** Two-digit registration year. */
  year: number;
  /** Running number within the category and maker, 1 to 9999. */
  number: number;
};

export type ObjectStockCodePrefix = Omit<ObjectStockCodeParts, "number">;

/** The maker segment for an item: its `Maker_Code`, or `GEN` when blank. */
export function makerSegment(makerCode: string | null | undefined): string {
  const trimmed = makerCode?.trim() ?? "";
  return trimmed === "" ? GENERIC_MAKER_CODE : trimmed;
}

export function parseObjectStockCode(value: string): ObjectStockCodeParts | null {
  if (!OBJECT_STOCK_CODE_PATTERN.test(value)) return null;
  const parts = parseStockCode(value);
  if (!parts || parts.kind !== "object" || !isObjectCategoryCode(parts.artist)) return null;
  return { category: parts.artist, maker: parts.second, year: parts.year, number: parts.number };
}

export function isObjectStockCode(value: string): boolean {
  return parseObjectStockCode(value) !== null;
}

/** The register's stock-code series of a Bid item: kind object, category, maker. */
export function objectSeries(prefix: Pick<ObjectStockCodePrefix, "category" | "maker">) {
  return { kind: "object" as const, artist: prefix.category, second: prefix.maker };
}

export function formatObjectStockCode(parts: ObjectStockCodeParts): string {
  if (!MAKER_CODE_PATTERN.test(parts.maker)) {
    throw new StockCodeError(
      `Maker code "${parts.maker}" must be 2 to 4 capital letters or digits`,
    );
  }
  return formatStockCode({ ...objectSeries(parts), year: parts.year, number: parts.number });
}

/**
 * The next Bid item code for a category and maker, given the highest number already issued for
 * them in any year (null when none). Throws when the run is full rather than reusing a number.
 */
export function nextObjectStockCode(
  prefix: ObjectStockCodePrefix,
  highestIssued: number | null,
): string {
  const next = (highestIssued ?? 0) + 1;
  if (next > STOCK_CODE_MAX_NUMBER) {
    throw new StockCodeError(
      `${prefix.category}-${prefix.maker} has used all ${STOCK_CODE_MAX_NUMBER} numbers`,
    );
  }
  return formatObjectStockCode({ ...prefix, number: next });
}
