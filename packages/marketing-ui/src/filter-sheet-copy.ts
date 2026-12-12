/**
 * The words on every filter sheet, in one place so the products read alike: the title, the
 * button that empties the filters, and the button that closes the sheet on the results.
 */
export const FILTER_SHEET_COPY = {
  title: "Filters",
  clearAll: "Clear all",
  cancel: "Cancel",
  description: "Refine results. Changes apply when you confirm.",
} as const;

/** "Show 12 results", "Show 1 result"; without a count (still loading) "Show results". */
export function showResultsLabel(count?: number): string {
  if (count === undefined) return "Show results";
  return `Show ${count.toLocaleString("en-GB")} ${count === 1 ? "result" : "results"}`;
}
