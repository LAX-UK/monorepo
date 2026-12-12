import { formatCount } from "@auction/ui/lax/count";
import { FILTER_SHEET_COPY } from "./filter-sheet-copy.js";

/**
 * "Show results (12)"; without a count (still loading) "Show results". Its own module because
 * `formatCount` builds a number formatter on import: the sheet's default words must not pull it in.
 */
export function showResultsLabel(count?: number): string {
  if (count === undefined) return FILTER_SHEET_COPY.showResults;
  return `${FILTER_SHEET_COPY.showResults} (${formatCount(count)})`;
}
