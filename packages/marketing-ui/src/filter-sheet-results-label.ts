import { FILTER_SHEET_SHOW_RESULTS } from "./filter-sheet-copy.js";

/**
 * "Show results (12)"; without a count (still loading) "Show results". With `capped` the count is
 * a floor, "Show results (12+)" (a page of more to come). The count is grouped the way every LAX
 * page groups numbers ("1,234"); `toLocaleString` rather than a shared formatter so a product's
 * catalogue bundle does not carry one for a single label.
 */
export function showResultsLabel(count?: number, options?: { capped?: boolean }): string {
  if (count === undefined) return FILTER_SHEET_SHOW_RESULTS;
  return `${FILTER_SHEET_SHOW_RESULTS} (${count.toLocaleString("en-GB")}${options?.capped ? "+" : ""})`;
}

/**
 * What a screen reader hears when the results button's count changes: "12 results", "1 result",
 * "12+ results". A label without a count ("Show results") is read as it is.
 */
export function resultsAnnouncement(label: string): string {
  const match = /\(([\d,]+)(\+?)\)$/.exec(label);
  if (!match) return label;
  const [, grouped = "", more = ""] = match;
  return `${grouped}${more} ${grouped === "1" && !more ? "result" : "results"}`;
}
