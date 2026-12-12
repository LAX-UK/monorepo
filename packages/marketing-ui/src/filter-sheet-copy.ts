import { formatCount } from "@auction/ui/lax/count";

/**
 * The words on every filter sheet, in one place so the products read alike: the title, the
 * button that empties the filters, and the button that closes the sheet on the results.
 */
export const FILTER_SHEET_COPY = {
  title: "Filters",
  clearAll: "Reset all",
  cancel: "Cancel",
  showResults: "Show results",
  description: "Choose filters, then show results.",
} as const;

/** "Show results (12)"; without a count (still loading) "Show results". */
export function showResultsLabel(count?: number): string {
  if (count === undefined) return FILTER_SHEET_COPY.showResults;
  return `${FILTER_SHEET_COPY.showResults} (${formatCount(count)})`;
}
