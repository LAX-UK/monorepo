import { FILTER_SHEET_SHOW_RESULTS } from "./filter-sheet-copy.js";

/**
 * "Show results (12)"; without a count (still loading) "Show results". The count is grouped the
 * way every LAX page groups numbers ("1,234"); `toLocaleString` rather than a shared formatter so
 * a product's catalogue bundle does not carry one for a single label.
 */
export function showResultsLabel(count?: number): string {
  if (count === undefined) return FILTER_SHEET_SHOW_RESULTS;
  return `${FILTER_SHEET_SHOW_RESULTS} (${count.toLocaleString("en-GB")})`;
}
