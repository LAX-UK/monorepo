"use client";

import { CatalogFilterLiveRegion } from "./catalog-filter-live-region.js";
import { FILTER_SHEET_COPY, showResultsLabel } from "./filter-sheet-copy.js";
import { SplitFilterSheet, type SplitFilterSheetProps } from "./split-filter-sheet.js";

export type MarketingFilterSheetProps = Omit<SplitFilterSheetProps, "description"> & {
  description?: string;
};

/**
 * Bottom sheet on mobile, right drawer on `lg+` — shared marketing filter surface. Its words
 * ("Filters", "Clear all", "Show results") come from `FILTER_SHEET_COPY`.
 */
export function MarketingFilterSheet({
  description = FILTER_SHEET_COPY.description,
  title = FILTER_SHEET_COPY.title,
  resetLabel = FILTER_SHEET_COPY.clearAll,
  cancelLabel = FILTER_SHEET_COPY.cancel,
  applyLabel,
  ...props
}: MarketingFilterSheetProps) {
  return (
    <>
      {applyLabel ? <CatalogFilterLiveRegion message={applyLabel} /> : null}
      <SplitFilterSheet
        title={title}
        description={description}
        resetLabel={resetLabel}
        cancelLabel={cancelLabel}
        applyLabel={applyLabel ?? showResultsLabel()}
        {...props}
      />
    </>
  );
}
