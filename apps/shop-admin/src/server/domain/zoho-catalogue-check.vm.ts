import type { HoldReason } from "@auction/artwork-register-contracts";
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

/**
 * The hold reasons, in the words staff read (the reasons staff see in Zoho's LAX_Sync_Issue).
 * Typed against the contracts' list, so a new hold reason fails the typecheck until it has a label.
 */
export const CATALOGUE_HOLD_REASON_LABEL: Record<HoldReason, string> = {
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
  base_price_missing: "Base price blank on prints LAX already offers",
  original_link_missing: "No original linked",
  original_not_in_register: "Original not in the LAX register yet",
  frame_in_use: "A removed frame is still in use",
  run_spec_taken: "Another run of the original has the same size and paper",
  companion_main_run_missing: "Companion run without its main run",
  companion_main_run_mismatch: "Main run is not the original's main run",
  original_has_several_main_runs: "The original already has a main run",
  run_deleted_with_sales: "Deleted in Zoho, but it has sales in LAX",
  lax_shop_refused: "lax shop's rules refused the change",
  stock_code_part_locked: "Artist or collection changed after the stock code was issued",
  stock_code_typed: "Stock code typed in Zoho (LAX issues it)",
  identity_code_conflict: "Stock code changed in Zoho (LAX keeps its own)",
  collection_code_missing: "No Collection_Code to issue the stock code",
  item_type_locked: "Item type changed after a lot was created",
  restricted_material: "Restricted material not cleared in LAX",
  unknown_code: "A value LAX does not know",
};

/** Reasons a record is left out, or would be added, rather than held. */
type OtherCatalogueReason =
  | "demo_artist"
  | "invalid_modified_time"
  | "missing_title"
  | "missing_artist"
  | "missing_stock_code"
  | "invalid_stock_code"
  | "missing_artist_code"
  | "duplicate_stock_code"
  | "not_an_original"
  | "code_parts_missing"
  | "stock_code_not_issuable"
  | "original_stock_code_unusable"
  | "run_not_readable"
  | "run_ref_not_derivable"
  | "not_found_in_zoho"
  | "would_issue_stock_code"
  | "first_import"
  | "apply_failed"
  | "record_busy";

export const CATALOGUE_OTHER_REASON_LABEL: Record<OtherCatalogueReason, string> = {
  // Skips.
  demo_artist: "Test artist, left out on purpose",
  invalid_modified_time: "Zoho gave no usable edit time",
  missing_title: "No title",
  missing_artist: "No artist",
  missing_stock_code: "No stock code",
  invalid_stock_code: "Stock code is not in the LAX format",
  missing_artist_code: "The artist has no code",
  duplicate_stock_code: "Another record already has this stock code",
  not_an_original: "A print in Products, not an original",
  code_parts_missing: "No artist code or collection to issue a stock code",
  stock_code_not_issuable: "No stock number left in this artist and collection",
  original_stock_code_unusable: "The original's stock code cannot make a print group",
  run_not_readable: "The run could not be read",
  run_ref_not_derivable: "No run reference can be made from its size and paper",
  not_found_in_zoho: "Deleted in Zoho",
  apply_failed: "Not applied yet: read again on the next check",
  record_busy: "Busy in another check: read again on the next one",
  // Creates.
  would_issue_stock_code: "LAX would issue the stock code",
  first_import: "First time LAX reads this run",
};

const REASON_LABEL: Readonly<Record<string, string>> = {
  ...CATALOGUE_OTHER_REASON_LABEL,
  ...CATALOGUE_HOLD_REASON_LABEL,
};

export function catalogueReasonLabel(reason: string): string {
  return Object.hasOwn(REASON_LABEL, reason) ? (REASON_LABEL[reason] as string) : "Another reason";
}

export type CatalogueRunNotice = {
  id: "flags_out_of_order" | "full_pass_pending";
  tone: "warning" | "danger";
  title: string;
  detail: string;
};

/**
 * What a live pass asks the integration owner to act on: the flags out of order (the worker is
 * live while shop-api is still on `PRINT_CATALOGUE_MASTER=lax`, so nothing is applied and the
 * check re-reads from the same point), and the allow-list's full pass waiting after failed ones.
 */
export function catalogueRunNotices(
  run: AdminCatalogueCheckRun,
  formatTime: (iso: string) => string,
): CatalogueRunNotice[] {
  const notices: CatalogueRunNotice[] = [];
  if (run.flagsOutOfOrder) {
    const records = run.flagsOutOfOrder === 1 ? "1 record" : `${run.flagsOutOfOrder} records`;
    notices.push({
      id: "flags_out_of_order",
      tone: "danger",
      title: "Flags out of order: nothing was applied",
      detail: `lax shop refused ${records} because it still masters the print catalogue (PRINT_CATALOGUE_MASTER=lax) while the sync from Zoho is live. Set PRINT_CATALOGUE_MASTER=zoho on shop-api (cut-over step 3), or put the sync back to dry run. Each check reads these records again until then.`,
    });
  }
  if (run.fullPassPending) {
    const { failures, retryAt } = run.fullPassPending;
    const times = failures === 1 ? "The last full check" : `The last ${failures} full checks`;
    notices.push({
      id: "full_pass_pending",
      tone: failures >= 2 ? "danger" : "warning",
      title: "Full check waiting after a failed one",
      detail: `${times} after the allow-list changed did not finish, so this check read only recent changes. The next full check runs at ${formatTime(retryAt)} or at night, whichever is first.`,
    });
  }
  return notices;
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
