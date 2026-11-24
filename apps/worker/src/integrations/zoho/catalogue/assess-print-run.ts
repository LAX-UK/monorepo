import {
  type AppliedPrintRun,
  type ArtworkRegisterEntry,
  type CatalogueHold,
  type PrintRunLaxState,
  type RunRole,
  type SiblingRun,
  StockCodeError,
  ZOHO_EDITION_TYPE_VALUES,
  editionTypeFromZoho,
  isPrintFrameCode,
  laxSyncIssue,
  ledgerMirrorKey,
  printCodeForOriginal,
  printRunHolds,
  runRefFor,
  runRoleFromZoho,
} from "@auction/artwork-register-contracts";
import type { ZohoCatalogueOutcomeInput } from "@auction/persistence/interfaces";
import type { CataloguePrintRun, CatalogueSiblingRun } from "./catalogue-records.js";
import type { PrintRunListing, PrintRunSales } from "./print-run-lax-facts.js";

/** What LAX holds for a run, read by the caller. Nothing here reads or writes. */
export type PrintRunContext = {
  /** The register entry of the linked original, or null when it is not in the register. */
  original: ArtworkRegisterEntry | null;
  /** The run's own register row (keyed to its `Print_Products` id), main runs only. */
  printRow: ArtworkRegisterEntry | null;
  /** The Zoho Product id of the original the run's register row was made from, if any. */
  appliedOriginalZohoId: string | null;
  listing: PrintRunListing | null;
  sales: PrintRunSales;
  /** The other `Print_Products` records of the same original. */
  siblings: readonly CatalogueSiblingRun[];
  /** On `ZOHO_PRINT_CATALOGUE_ALLOWLIST` (the canary of the later live switch). */
  allowlisted: boolean;
};

const EDITION_TYPE_OF_RUN_KIND = { limited: "numbered", open: "open" } as const;

/** What LAX applied last, from the run's listing, once the run is in LAX; null on first import. */
export function appliedFromListing(
  run: CataloguePrintRun,
  role: RunRole,
  ctx: PrintRunContext,
): AppliedPrintRun | null {
  const { listing } = ctx;
  const imported = role === "main" ? ctx.printRow !== null : run.runRef !== null;
  if (!listing || !imported || !listing.runKind) return null;
  const editionType = EDITION_TYPE_OF_RUN_KIND[listing.runKind];
  return {
    linkedOriginalArtwork: ctx.appliedOriginalZohoId ?? run.linkedOriginalArtwork ?? "",
    runRole: role,
    // LAX keeps no copy of Zoho's main run link yet; the run's own value stands for it.
    mainPrintRun: role === "companion" ? run.mainPrintRun : null,
    editionType,
    totalEditionQuantity: editionType === "numbered" ? listing.runSize : null,
    printSize: listing.printSize ?? run.printSize ?? "",
    printPaper: listing.printPaper ?? run.printPaper ?? "",
    // LAX Shop keeps no list of offered frames yet (PR 3 adds it), so no frame is in use by it.
    framesOffered: run.framesOffered.filter(isPrintFrameCode),
  };
}

function siblingRuns(siblings: readonly CatalogueSiblingRun[], selfId: string): SiblingRun[] {
  return siblings.flatMap((s) => {
    const role = runRoleFromZoho(s.runRole);
    if (s.id === selfId || role === null) return [];
    return [{ zohoId: s.id, role, printSize: s.printSize, printPaper: s.printPaper }];
  });
}

function holdRows(holds: readonly CatalogueHold[]): ZohoCatalogueOutcomeInput["holds"] {
  return holds.map((h) => ({ ...h }));
}

type Change = { from: unknown; to: unknown };

/** The Zoho-owned fields that differ from what LAX Shop's listing holds. */
function listingChanges(run: CataloguePrintRun, listing: PrintRunListing): Record<string, Change> {
  const changes: Record<string, Change> = {};
  const compare = (field: string, lax: unknown, zoho: unknown) => {
    if (zoho !== null && zoho !== undefined && zoho !== lax)
      changes[field] = { from: lax, to: zoho };
  };
  compare("Name", listing.title, run.name);
  const type = editionTypeFromZoho(run.editionType);
  const laxType = listing.runKind ? EDITION_TYPE_OF_RUN_KIND[listing.runKind] : null;
  if (type !== null && type !== laxType) {
    changes.Edition_Type = {
      from: laxType ? ZOHO_EDITION_TYPE_VALUES[laxType] : null,
      to: ZOHO_EDITION_TYPE_VALUES[type],
    };
  }
  if (type === "numbered") {
    compare("Total_Edition_Quantity", listing.runSize, run.totalEditionQuantity);
    compare("Collector_Allocation", listing.allocBuyer, run.collectorAllocation);
    compare("Artist_Allocation", listing.allocArtist, run.artistAllocation);
    compare("LAX_Allocation", listing.allocLax, run.laxAllocation);
  }
  compare("Print_Size", listing.printSize, run.printSize);
  compare("Print_Paper", listing.printPaper, run.printPaper);
  compare("Base_Price", listing.printPricePence, run.basePricePence);
  return changes;
}

function outcome(
  run: CataloguePrintRun,
  fields: Pick<ZohoCatalogueOutcomeInput, "outcome" | "reason" | "code"> &
    Partial<Pick<ZohoCatalogueOutcomeInput, "holds">>,
  detail: Record<string, unknown>,
): ZohoCatalogueOutcomeInput {
  return {
    module: "Print_Products",
    zohoRecordId: run.id,
    title: run.name,
    zohoModifiedAt: run.modifiedAt,
    holds: [],
    detail,
    ...fields,
  };
}

/**
 * Decides what a `Print_Products` record means for LAX, as the dry run reports it (design 2.2):
 *
 * - **hold** when any rule of 3.1 holds it (the reasons are those of `printRunHolds`);
 * - **create** on the run's first import: the register row (main), the `LAX_Run_Ref`, the
 *   `Edition_Ledgers` key and the Shop listing LAX would make, with the codes it would issue;
 * - **update** when a Zoho-owned field differs from the listing, **unchanged** otherwise;
 * - **skipped** when the record cannot be read or its original's stock code cannot make a group.
 *
 * Pure: the caller reads the record, the register and LAX Shop, and only records the result.
 */
export function assessPrintRun(
  run: CataloguePrintRun,
  ctx: PrintRunContext,
): ZohoCatalogueOutcomeInput {
  const base = { allowlisted: ctx.allowlisted };
  if (!run.modifiedAt) {
    return outcome(run, { outcome: "skipped", reason: "invalid_modified_time", code: null }, base);
  }

  const role = runRoleFromZoho(run.runRole);
  const applied = role === null ? null : appliedFromListing(run, role, ctx);
  const state: PrintRunLaxState = {
    applied,
    runRef: run.runRef,
    originalInRegister: ctx.original?.kind === "original",
    firstSaleAt: ctx.sales.firstSaleAt,
    highestNumberAllocated: ctx.sales.highestNumber,
    allocated: ctx.sales.allocated,
    priceFloorPence: ctx.listing?.printPriceFloorPence ?? null,
    laxPricePence: ctx.listing?.printPricePence ?? null,
    framesInUse: [],
    siblingRuns: siblingRuns(ctx.siblings, run.id),
  };
  const holds = printRunHolds(run, state);
  const detail: Record<string, unknown> = {
    ...base,
    role,
    listingArtworkId: ctx.listing?.artworkId ?? null,
    sold: ctx.sales.allocated,
  };
  if (holds.length > 0) {
    return outcome(
      run,
      {
        outcome: "hold",
        reason: holds[0]?.reason ?? null,
        code: run.runRef,
        holds: holdRows(holds),
      },
      { ...detail, laxSyncIssue: laxSyncIssue(holds) },
    );
  }
  // No hold means the role is known, the original is in the register, and size and paper are codes.
  if (role === null || !ctx.original || !run.printSize || !run.printPaper) {
    return outcome(run, { outcome: "skipped", reason: "run_not_readable", code: null }, detail);
  }

  let printGroupId: string;
  try {
    printGroupId = printCodeForOriginal(ctx.original.stockCode);
  } catch (error) {
    if (!(error instanceof StockCodeError)) throw error;
    return outcome(
      run,
      { outcome: "skipped", reason: "original_stock_code_unusable", code: null },
      { ...detail, originalStockCode: ctx.original.stockCode },
    );
  }
  const runRef = runRefFor({
    runRef: run.runRef,
    printGroupId,
    size: run.printSize,
    paper: run.printPaper,
  });
  if (runRef === null) {
    return outcome(
      run,
      { outcome: "skipped", reason: "run_ref_not_derivable", code: null },
      detail,
    );
  }
  if (role === "main" && run.printGroupId !== null && run.printGroupId !== printGroupId) {
    // An identity code is never taken from Zoho (3.1): LAX keeps its own and says so.
    detail.printGroupIdDiffers = { zoho: run.printGroupId, lax: printGroupId };
  }
  const ledgerKey =
    role === "main" ? ledgerMirrorKey({ role, printGroupId }) : ledgerMirrorKey({ role, runRef });

  if (!applied) {
    return outcome(
      run,
      { outcome: "create", reason: "first_import", code: runRef },
      {
        ...detail,
        wouldIssue: {
          printGroupId: role === "main" ? printGroupId : null,
          mainPrintGroupId: printGroupId,
          runRef,
          ledgerKey,
          registerRow: role === "main" && ctx.printRow === null ? printGroupId : null,
          listing: ctx.listing ? "link_existing" : "create_draft",
        },
      },
    );
  }

  const changes = ctx.listing ? listingChanges(run, ctx.listing) : {};
  const changed = Object.keys(changes).length > 0;
  return outcome(
    run,
    { outcome: changed ? "update" : "unchanged", reason: null, code: runRef },
    { ...detail, ...(changed ? { changes } : {}) },
  );
}
