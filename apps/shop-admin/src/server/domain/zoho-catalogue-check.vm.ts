import type { AdminCatalogueCheckRun } from "@auction/shop-contracts";

export type CatalogueFigure = { id: string; label: string; value: string };

/** How a pass ended, in the words staff read. */
export const CATALOGUE_RUN_STATUS_LABEL: Record<AdminCatalogueCheckRun["status"], string> = {
  running: "Running",
  finished: "Finished",
  stopped_credit_floor: "Stopped: Zoho API credits are low",
  scope_missing: "Stopped: LAX may not read Print_Products in Zoho",
  failed: "Failed",
};

export const CATALOGUE_RUN_STATUS_TONE: Record<
  AdminCatalogueCheckRun["status"],
  "success" | "warning" | "danger" | "neutral"
> = {
  running: "neutral",
  finished: "success",
  stopped_credit_floor: "warning",
  scope_missing: "danger",
  failed: "danger",
};

export const CATALOGUE_MODULE_LABEL = {
  Products: "Originals",
  Print_Products: "Print runs",
} as const;

const REASON_LABEL: Record<string, string> = {
  // Skips.
  demo_artist: "Test artist, left out on purpose",
  invalid_modified_time: "Zoho gave no usable edit time",
  missing_title: "No title",
  missing_artist: "No artist",
  not_an_original: "A print in Products, not an original",
  code_parts_missing: "No artist code or collection to issue a stock code",
  stock_code_not_issuable: "No stock number left in this artist and collection",
  original_stock_code_unusable: "The original's stock code cannot make a print group",
  run_not_readable: "The run could not be read",
  run_ref_not_derivable: "No run reference can be made from its size and paper",
  not_found_in_zoho: "Deleted in Zoho",
  // Holds (the reasons staff see in Zoho's LAX_Sync_Issue).
  numbered_plan_missing: "Numbered edition without its plan",
  numbered_plan_not_whole: "Edition plan is not whole numbers",
  allocations_do_not_add_up: "Allocations do not add up to the edition size",
  open_plan_filled: "Open edition with numbered plan fields filled in",
  open_ratio_invalid: "Open ratio parts are not whole numbers",
  open_ratio_all_zero: "Open ratio parts are all 0",
  edition_below_allocated: "Edition size below the numbers already allocated",
  allocation_below_allocated: "An allocation below what is already allocated",
  edition_raised_after_first_sale: "Numbered edition raised after its first sale",
  edition_type_locked: "Edition type changed after a sale",
  run_link_locked: "Original, role or main run changed after import",
  print_spec_locked: "Size or paper changed after the run reference was issued",
  base_price_below_floor: "Base price below the artist's floor",
  original_link_missing: "No original linked",
  original_not_in_register: "Original not in the LAX register yet",
  frame_in_use: "A removed frame is still in use",
  run_spec_taken: "Another run of the original has the same size and paper",
  companion_main_run_missing: "Companion run without its main run",
  companion_main_run_mismatch: "Main run is not the original's main run",
  original_has_several_main_runs: "The original already has a main run",
  run_deleted_with_sales: "Deleted in Zoho, but it has sales in LAX",
  stock_code_part_locked: "Artist or collection changed after the stock code was issued",
  stock_code_typed: "Stock code typed in Zoho (LAX issues it)",
  collection_code_missing: "No Collection_Code to issue the stock code",
  unknown_code: "A value LAX does not know",
};

export function catalogueReasonLabel(reason: string): string {
  return REASON_LABEL[reason] ?? "Another reason";
}

/** The headline figures of a pass; a dry run always says what LAX would do. */
export function catalogueFigures(run: AdminCatalogueCheckRun): CatalogueFigure[] {
  const sum = (key: keyof AdminCatalogueCheckRun["outcomes"]["Products"]) =>
    run.outcomes.Products[key] + run.outcomes.Print_Products[key];
  return [
    { id: "originals", label: "Originals read", value: String(run.readProducts) },
    { id: "runs", label: "Print runs read", value: String(run.readPrintProducts) },
    { id: "create", label: "Would be added", value: String(sum("create")) },
    { id: "update", label: "Would be updated", value: String(sum("update")) },
    { id: "hold", label: "Would be held", value: String(sum("hold")) },
    { id: "skipped", label: "Left out", value: String(sum("skipped")) },
  ];
}
