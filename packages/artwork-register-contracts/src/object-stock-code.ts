import { type ObjectCategoryCode, isObjectCategoryCode } from "./item-type.js";
import { STOCK_CODE_MAX_NUMBER, StockCodeError } from "./stock-code.js";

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
 * Kept apart from `parseStockCode` on purpose: originals and prints read exactly as before, and
 * nothing that reads a register stock code today starts accepting `OBJ` until Bid items are wired.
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
  const match = OBJECT_STOCK_CODE_PATTERN.exec(value);
  if (!match) return null;
  const [, category, maker, year, number] = match;
  const parsedNumber = Number(number);
  if (parsedNumber < 1 || !isObjectCategoryCode(category as string)) return null;
  return {
    category: category as ObjectCategoryCode,
    maker: maker as string,
    year: Number(year),
    number: parsedNumber,
  };
}

export function isObjectStockCode(value: string): boolean {
  return parseObjectStockCode(value) !== null;
}

function assertObjectPrefix(prefix: ObjectStockCodePrefix): void {
  if (!isObjectCategoryCode(prefix.category)) {
    throw new StockCodeError(`Category "${prefix.category}" must be WAT, JWL or OBJ`);
  }
  if (!MAKER_CODE_PATTERN.test(prefix.maker)) {
    throw new StockCodeError(
      `Maker code "${prefix.maker}" must be 2 to 4 capital letters or digits`,
    );
  }
  if (!Number.isInteger(prefix.year) || prefix.year < 0 || prefix.year > 99) {
    throw new StockCodeError(`Year ${prefix.year} must be a two-digit year`);
  }
}

export function formatObjectStockCode(parts: ObjectStockCodeParts): string {
  if (!Number.isInteger(parts.number) || parts.number < 1 || parts.number > STOCK_CODE_MAX_NUMBER) {
    throw new StockCodeError(
      `Number ${parts.number} must be between 1 and ${STOCK_CODE_MAX_NUMBER}`,
    );
  }
  assertObjectPrefix(parts);
  const year = String(parts.year).padStart(2, "0");
  const number = String(parts.number).padStart(4, "0");
  return `LAX-OBJ-${parts.category}-${parts.maker}-${year}-${number}`;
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
