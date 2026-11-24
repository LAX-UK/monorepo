/**
 * The one-off migration that makes Zoho the print catalogue master (design
 * zoho-catalogue-master, sections 4.1 to 4.3). It matches each LAX Shop print run (main or
 * companion listing) with its `Print_Products` record, puts it in one class, and works out the
 * Zoho writes `--apply` makes for it. Pure: the worker reads LAX and Zoho, and writes.
 *
 * - `matched`: one Zoho record by all keys, Zoho-owned fields agree. Link only.
 * - `matched_fill`: matched, and Zoho has blanks LAX fills (the new fields and the `LAX_*` limits).
 * - `matched_open_convert`: a matched open run whose numbered fields hold edition-row counts (what
 *   the mirror wrote before rule 6): they are blanked and the ratio written, nothing re-divided.
 * - `matched_differs`: a Zoho-owned field differs and is not blank. Nothing is written.
 * - `lax_only`: no Zoho record (and every companion run on the first run): created from LAX.
 * - `zoho_only`: a Zoho record no LAX run claims; adopted by the inbound sync after the flip.
 * - `ambiguous`: several Zoho records for one run. Nothing; staff merge in Zoho.
 * - `blocked`: LAX cannot name the run (several main runs, an unusable stock code, the original
 *   not in the register, two runs with one size and paper, a size, paper or frame with no code).
 *
 * A field Zoho owns is only ever filled when blank, or blanked by the open conversion; a field
 * LAX owns (`Print_Group_ID`, `LAX_Run_Ref`, `LAX_*` limits, the ledger) is written whenever it
 * differs. So a second apply finds nothing to write, and a run once applied classifies `matched`.
 */

import { LONDON_TIME_ZONE, dayKey } from "@auction/datetime";
import type { NumberedPlanFields, OpenRatioFields } from "./print-run-plan.js";
import {
  type RunRole,
  ZOHO_RUN_ROLE_VALUES,
  deriveRunRef,
  ledgerMirrorKey,
  runRoleFromZoho,
} from "./print-run.js";
import {
  PRINT_FRAME_CODES,
  type PrintAllocationCode,
  type PrintFrameCode,
  type PrintPaperCode,
  type PrintSizeCode,
} from "./print-sku.js";
import { StockCodeError, printCodeForOriginal } from "./stock-code.js";

export const MIGRATION_CLASSES = [
  "matched",
  "matched_fill",
  "matched_open_convert",
  "matched_differs",
  "lax_only",
  "zoho_only",
  "ambiguous",
  "blocked",
] as const;
export type MigrationClass = (typeof MIGRATION_CLASSES)[number];

/** The classes the cut-over may proceed with (4.3 step 2); anything else is settled first. */
export const MIGRATION_SETTLED_CLASSES: readonly MigrationClass[] = [
  "matched",
  "matched_fill",
  "matched_open_convert",
  "lax_only",
  "zoho_only",
];

/** The classes `--apply` writes to Zoho for. */
export const MIGRATION_APPLIED_CLASSES: readonly MigrationClass[] = [
  "matched",
  "matched_fill",
  "matched_open_convert",
  "lax_only",
];

export const MIGRATION_BLOCKS = [
  "several_main_runs",
  "original_not_in_register",
  "stock_code_unusable",
  "edition_not_recorded",
  "print_size_not_coded",
  "print_paper_not_coded",
  "frames_not_coded",
  "same_size_and_paper",
  "register_row_record_missing",
  "main_run_not_settled",
] as const;
export type MigrationBlock = (typeof MIGRATION_BLOCKS)[number];

/**
 * What staff do to settle each block, shown next to it in the report: one blocked run refuses the
 * whole apply, so the report says how to clear it, not only why.
 */
export const MIGRATION_BLOCK_ACTIONS: Readonly<Record<MigrationBlock, string>> = {
  several_main_runs:
    "Keep one main run on the original in LAX Admin; make the others companions or end them",
  original_not_in_register: "Add the original to the artwork register",
  stock_code_unusable: "Correct the original's stock code in the artwork register",
  edition_not_recorded: "Record the run's edition (numbered plan or open ratio) on the LAX listing",
  print_size_not_coded: "Set the listing's print size to an ISO size (A4, A3, A2 or A1)",
  print_paper_not_coded:
    "Set the listing's paper to one with a code (cotton, baryta, Hahnemühle, Munken)",
  frames_not_coded:
    "Set a frame code (UNF, FRB, FRW or FRN) on the listing's print frame, or offer a catalogue frame",
  same_size_and_paper:
    "Give one of the runs of this original a different size or paper, or end the duplicate",
  register_row_record_missing:
    "The register row points at a Zoho record that no longer exists: restore it in Zoho or relink the row",
  main_run_not_settled: "Settle the companion's main run first",
};

export const MIGRATION_AMBIGUITIES = ["several_zoho_records", "print_group_id_differs"] as const;
export type MigrationAmbiguity = (typeof MIGRATION_AMBIGUITIES)[number];

/** Report lines that are not a run's class (4.2, "Also reported"). */
export const MIGRATION_FINDINGS = [
  "ledger_missing",
  "ledger_orphaned",
  "sku_missing_in_zoho",
  "sku_outside_offer",
  "sku_duplicate",
  "open_group_numbered_fields",
  "zoho_name_differs",
] as const;
export type MigrationFinding = (typeof MIGRATION_FINDINGS)[number];

/** A value as written to Zoho: lookups by record id, a multi-select as a list, blank as null. */
export type ZohoWriteValue = string | number | boolean | null | readonly string[];
export type ZohoWrite = Record<string, ZohoWriteValue>;

/** What LAX holds for a run, in Zoho's terms: codes, counts and pence. */
export type MigrationLaxRun = {
  /** The run's LAX Shop listing (`shop_artwork.id`). */
  artworkId: string;
  title: string;
  role: RunRole;
  /** A companion's main-run listing; null for a main run. */
  mainArtworkId: string | null;
  original: {
    /** The original's Zoho Product id; null when the original has none. */
    zohoProductId: string | null;
    /** The original's register stock code, when the original is in the register. */
    stockCode: string | null;
  };
  /** Main runs: the Zoho record id of the run's register `LAX-PRT` row, when it has one. */
  registerZohoId: string | null;
  /** Main-run listings made from the same original, this one included. */
  mainRunsOnOriginal: number;
  /** Null when LAX's free-text size or paper has no code (a SKU is never guessed). */
  size: PrintSizeCode | null;
  paper: PrintPaperCode | null;
  /** The frames the listing sells with; empty when none has a code (framed by the artist). */
  frames: readonly PrintFrameCode[];
  basePricePence: number | null;
  priceFloorPence: number | null;
  /** Main runs only: proofs kept outside the run, by kind; null where LAX records none. */
  proofs: { AP: number | null; PP: number | null; HC: number | null; BAT: number | null };
  edition:
    | { type: "numbered"; plan: NumberedPlanFields }
    | { type: "open"; ratio: OpenRatioFields }
    | null;
  /** LAX's facts Zoho's validation rules read (1.3): sold on paid, unreleased orders. */
  limits: {
    firstSaleAt: Date | null;
    highestNumber: number;
    allocated: Record<PrintAllocationCode, number>;
  };
  /** The run's actuals for `Edition_Ledgers` (1.4). */
  actuals: { collector: number; artist: number; lax: number; heldForCollector: number };
};

/** A `Print_Products` record as the migration reads it. */
export type MigrationZohoRun = {
  id: string;
  name: string | null;
  linkedOriginalArtwork: string | null;
  runRole: string | null;
  mainPrintRun: string | null;
  editionType: string | null;
  totalEditionQuantity: number | null;
  collectorAllocation: number | null;
  artistAllocation: number | null;
  laxAllocation: number | null;
  openRatioCollector: number | null;
  openRatioArtist: number | null;
  openRatioLax: number | null;
  printSize: string | null;
  printPaper: string | null;
  framesOffered: readonly string[];
  basePricePence: number | null;
  proofsAp: number | null;
  proofsPp: number | null;
  proofsHc: number | null;
  proofsBat: number | null;
  printGroupId: string | null;
  runRef: string | null;
  /** `LAX_First_Sale` as Zoho holds it, `YYYY-MM-DD`. */
  laxFirstSale: string | null;
  laxHighestNumberAllocated: number | null;
  laxAllocatedCol: number | null;
  laxAllocatedArt: number | null;
  laxAllocatedLax: number | null;
  laxPriceFloorPence: number | null;
};

/** An `Edition_Ledgers` record as the migration reads it. */
export type MigrationZohoLedger = {
  id: string;
  mirrorKey: string | null;
  linkedPrintProductGroup: string | null;
  totalEdition: number | null;
  assignedToClient: number | null;
  assignedToArtist: number | null;
  assignedToLax: number | null;
  printSold: number | null;
  heldForCollector: number | null;
};

/** A Zoho field that differs from LAX and is not blank: listed for staff, never written. */
export type MigrationDifference = { field: string; lax: ZohoWriteValue; zoho: ZohoWriteValue };

export type MigrationRunPlan = {
  class: Exclude<MigrationClass, "zoho_only">;
  /** Why a run is blocked or ambiguous; empty otherwise. */
  reasons: (MigrationBlock | MigrationAmbiguity)[];
  printGroupId: string | null;
  runRef: string | null;
  ledgerKey: string | null;
  /** The matched record; null for `lax_only`, `blocked` and `ambiguous`. */
  zohoRecordId: string | null;
  /** The ids of every Zoho record that claimed the run (several when ambiguous). */
  candidateIds: string[];
  differs: MigrationDifference[];
  /**
   * The `Print_Products` fields apply writes, by API name: every field of a new record, or only
   * the fields that change on a matched one. Null when nothing is written to the record.
   * `Main_Print_Run` of a companion whose main run is created in the same apply is null here and
   * filled in by the caller once the main run's record exists.
   */
  printProductWrite: ZohoWrite | null;
  /** What Zoho held for each field of `printProductWrite` before it (null for a new record). */
  printProductBefore: ZohoWrite | null;
  /** The `Edition_Ledgers` fields apply writes, or null; created when `ledgerBefore` is null. */
  ledgerWrite: ZohoWrite | null;
  ledgerBefore: ZohoWrite | null;
  /** The register `LAX-PRT` row to add (main runs not yet linked); null when it exists. */
  registerLink: { printGroupId: string } | null;
  findings: MigrationFinding[];
};

export type MigrationRunContext = {
  /** Every Zoho record that matches the run by any key (4.1). */
  candidates: readonly MigrationZohoRun[];
  /** Whether a register row points at a record that is not in Zoho. */
  registerRecordMissing: boolean;
  /** The run's ledger, found by its mirror key. */
  ledger: MigrationZohoLedger | null;
  /** A companion's main run, as classified (the record it is matched to, if any). */
  main: { class: MigrationClass; zohoRecordId: string | null } | null;
  /** Another LAX run of the same original has the same size and paper. */
  sameSpecAsAnotherRun: boolean;
};

const ZOHO_EDITION_TYPE = { numbered: "Numbered", open: "Open" } as const;

/** The ratio of an open run made before the collector share: artist and LAX percent, no collector. */
export function openRatioOfLegacySplit(artistPct: number): OpenRatioFields {
  return { collector: 0, artist: artistPct, lax: 100 - artistPct };
}

/** Pence as Zoho's currency (pounds). */
export function poundsOf(pence: number): number {
  return Math.round(pence) / 100;
}

/** A date as Zoho's date field holds it: the London calendar day, `YYYY-MM-DD`. */
export function zohoDateOf(at: Date): string {
  return dayKey(at, LONDON_TIME_ZONE);
}

const isBlank = (value: ZohoWriteValue | undefined): boolean =>
  value === null ||
  value === undefined ||
  value === "" ||
  (Array.isArray(value) && value.length === 0);

function sameValue(a: ZohoWriteValue | undefined, b: ZohoWriteValue | undefined): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    const left = [...((a as readonly string[] | null) ?? [])].sort();
    const right = [...((b as readonly string[] | null) ?? [])].sort();
    return left.length === right.length && left.every((value, i) => value === right[i]);
  }
  return (a ?? null) === (b ?? null);
}

/** The frames in Zoho's order (`PRINT_FRAME_CODES`), so a list compares and reads the same. */
function frameList(frames: readonly string[]): string[] {
  return PRINT_FRAME_CODES.filter((code) => frames.includes(code));
}

type FieldPair = { field: string; lax: ZohoWriteValue; zoho: ZohoWriteValue };

/** The Zoho-owned fields of a run, as LAX would seed them and as Zoho holds them. */
function zohoOwnedPairs(
  lax: MigrationLaxRun,
  zoho: MigrationZohoRun | null,
  mainZohoId: string | null,
): FieldPair[] {
  const pairs: FieldPair[] = [
    {
      field: "Linked_Original_Artwork",
      lax: lax.original.zohoProductId,
      zoho: zoho?.linkedOriginalArtwork ?? null,
    },
    { field: "Run_Role", lax: ZOHO_RUN_ROLE_VALUES[lax.role], zoho: zoho?.runRole ?? null },
  ];
  if (lax.role === "companion") {
    pairs.push({ field: "Main_Print_Run", lax: mainZohoId, zoho: zoho?.mainPrintRun ?? null });
  }
  const edition = lax.edition;
  if (edition) {
    pairs.push({
      field: "Edition_Type",
      lax: ZOHO_EDITION_TYPE[edition.type],
      zoho: zoho?.editionType ?? null,
    });
    if (edition.type === "numbered") {
      pairs.push(
        {
          field: "Total_Edition_Quantity",
          lax: edition.plan.totalEditionQuantity,
          zoho: zoho?.totalEditionQuantity ?? null,
        },
        {
          field: "Collector_Allocation",
          lax: edition.plan.collectorAllocation,
          zoho: zoho?.collectorAllocation ?? null,
        },
        {
          field: "Artist_Allocation",
          lax: edition.plan.artistAllocation,
          zoho: zoho?.artistAllocation ?? null,
        },
        {
          field: "LAX_Allocation",
          lax: edition.plan.laxAllocation,
          zoho: zoho?.laxAllocation ?? null,
        },
      );
    } else {
      pairs.push(
        {
          field: "Open_Ratio_Collector",
          lax: edition.ratio.collector,
          zoho: zoho?.openRatioCollector ?? null,
        },
        {
          field: "Open_Ratio_Artist",
          lax: edition.ratio.artist,
          zoho: zoho?.openRatioArtist ?? null,
        },
        { field: "Open_Ratio_LAX", lax: edition.ratio.lax, zoho: zoho?.openRatioLax ?? null },
      );
    }
  }
  pairs.push(
    { field: "Print_Size", lax: lax.size, zoho: zoho?.printSize ?? null },
    { field: "Print_Paper", lax: lax.paper, zoho: zoho?.printPaper ?? null },
    {
      field: "Frames_Offered",
      lax: frameList(lax.frames),
      zoho: frameList(zoho?.framesOffered ?? []),
    },
    {
      field: "Base_Price",
      lax: lax.basePricePence === null ? null : poundsOf(lax.basePricePence),
      zoho: zoho?.basePricePence == null ? null : poundsOf(zoho.basePricePence),
    },
  );
  if (lax.role === "main") {
    pairs.push(
      { field: "Proofs_AP", lax: lax.proofs.AP, zoho: zoho?.proofsAp ?? null },
      { field: "Proofs_PP", lax: lax.proofs.PP, zoho: zoho?.proofsPp ?? null },
      { field: "Proofs_HC", lax: lax.proofs.HC, zoho: zoho?.proofsHc ?? null },
      { field: "Proofs_BAT", lax: lax.proofs.BAT, zoho: zoho?.proofsBat ?? null },
    );
  }
  return pairs;
}

/**
 * The `Print_Products` fields LAX keeps from its sales (design 1.3): `LAX_First_Sale` for every
 * run, and for a numbered run `LAX_Highest_Number_Allocated` and `LAX_Allocated_*`. An open run
 * leaves the numbered ones alone (rule 6). One list, read by the migration, the live sync's
 * write-back and the order mirror, so the three can never disagree on a value.
 */
export const RUN_SALE_FIELDS = [
  "LAX_First_Sale",
  "LAX_Highest_Number_Allocated",
  "LAX_Allocated_COL",
  "LAX_Allocated_ART",
  "LAX_Allocated_LAX",
] as const;

type RunSaleZoho = Pick<
  MigrationZohoRun,
  | "laxFirstSale"
  | "laxHighestNumberAllocated"
  | "laxAllocatedCol"
  | "laxAllocatedArt"
  | "laxAllocatedLax"
>;

function runSalePairs(
  lax: Pick<MigrationLaxRun, "edition" | "limits">,
  zoho: RunSaleZoho | null,
): FieldPair[] {
  const pairs: FieldPair[] = [
    {
      field: "LAX_First_Sale",
      lax: lax.limits.firstSaleAt ? zohoDateOf(lax.limits.firstSaleAt) : null,
      zoho: zoho?.laxFirstSale ?? null,
    },
  ];
  if (lax.edition?.type === "numbered") {
    pairs.push(
      {
        field: "LAX_Highest_Number_Allocated",
        lax: lax.limits.highestNumber,
        zoho: zoho?.laxHighestNumberAllocated ?? null,
      },
      {
        field: "LAX_Allocated_COL",
        lax: lax.limits.allocated.COL,
        zoho: zoho?.laxAllocatedCol ?? null,
      },
      {
        field: "LAX_Allocated_ART",
        lax: lax.limits.allocated.ART,
        zoho: zoho?.laxAllocatedArt ?? null,
      },
      {
        field: "LAX_Allocated_LAX",
        lax: lax.limits.allocated.LAX,
        zoho: zoho?.laxAllocatedLax ?? null,
      },
    );
  }
  return pairs;
}

/**
 * The order mirror's `Print_Products` write for a run (design 4.4, PR 3c): the sale fields
 * (`RUN_SALE_FIELDS`) **only where Zoho's value differs**, by the same pairs the migration and the
 * live sync's write-back use. A first sale whose prints were all refunded clears `LAX_First_Sale`,
 * as the write-back does. Null when Zoho already holds LAX's values.
 */
export function runSaleWrite(
  lax: Pick<MigrationLaxRun, "edition" | "limits">,
  zoho: RunSaleZoho,
): ZohoWrite | null {
  const write: ZohoWrite = {};
  for (const pair of runSalePairs(lax, zoho)) {
    if (!sameValue(pair.lax, pair.zoho)) write[pair.field] = pair.lax;
  }
  return Object.keys(write).length > 0 ? write : null;
}

/** The LAX-owned fields of a run: identity codes and the limits Zoho's validation rules read. */
function laxOwnedPairs(
  lax: MigrationLaxRun,
  zoho: MigrationZohoRun | null,
  ids: { printGroupId: string; runRef: string },
): FieldPair[] {
  const pairs: FieldPair[] = [];
  if (lax.role === "main") {
    pairs.push({
      field: "Print_Group_ID",
      lax: ids.printGroupId,
      zoho: zoho?.printGroupId ?? null,
    });
  }
  pairs.push({ field: "LAX_Run_Ref", lax: ids.runRef, zoho: zoho?.runRef ?? null });
  pairs.push(...runSalePairs(lax, zoho));
  pairs.push({
    field: "LAX_Price_Floor",
    lax: lax.priceFloorPence === null ? null : poundsOf(lax.priceFloorPence),
    zoho: zoho?.laxPriceFloorPence == null ? null : poundsOf(zoho.laxPriceFloorPence),
  });
  return pairs;
}

/** The numbered fields an open run must leave blank (rule 6), as Zoho holds them. */
function numberedFieldsOnOpenRun(zoho: MigrationZohoRun): FieldPair[] {
  return [
    { field: "Total_Edition_Quantity", lax: null, zoho: zoho.totalEditionQuantity },
    { field: "Collector_Allocation", lax: null, zoho: zoho.collectorAllocation },
    { field: "Artist_Allocation", lax: null, zoho: zoho.artistAllocation },
    { field: "LAX_Allocation", lax: null, zoho: zoho.laxAllocation },
  ].filter((pair) => !isBlank(pair.zoho));
}

/** The ledger LAX keeps for the run (1.4): numbered size as applied, actuals, held for collector. */
function wantedLedger(lax: MigrationLaxRun, key: string, recordId: string | null): ZohoWrite {
  const edition = lax.edition;
  const open = edition?.type === "open";
  const sold = lax.actuals.collector + lax.actuals.artist + lax.actuals.lax;
  return {
    LAX_Mirror_Key: key,
    Linked_Print_Product_Group: recordId,
    Total_Edition: edition?.type === "numbered" ? edition.plan.totalEditionQuantity : null,
    Assigned_To_Client: lax.actuals.collector,
    Assigned_To_Artist: lax.actuals.artist,
    Assigned_To_LAX: lax.actuals.lax,
    Print_Sold: sold,
    Held_For_Collector: open ? lax.actuals.heldForCollector : null,
  };
}

function ledgerHeld(ledger: MigrationZohoLedger): ZohoWrite {
  return {
    LAX_Mirror_Key: ledger.mirrorKey,
    Linked_Print_Product_Group: ledger.linkedPrintProductGroup,
    Total_Edition: ledger.totalEdition,
    Assigned_To_Client: ledger.assignedToClient,
    Assigned_To_Artist: ledger.assignedToArtist,
    Assigned_To_LAX: ledger.assignedToLax,
    Print_Sold: ledger.printSold,
    Held_For_Collector: ledger.heldForCollector,
  };
}

/**
 * The ledger fields that differ from LAX's (all LAX-owned, so always written), with the values
 * Zoho held. A new ledger (none in Zoho) is every field LAX has a value for. The caller passes the
 * run's record id once it exists, so a run created by the apply links its new ledger to it.
 */
export function migrationLedgerPlan(
  lax: MigrationLaxRun,
  key: string,
  recordId: string | null,
  ledger: MigrationZohoLedger | null,
): { write: ZohoWrite | null; before: ZohoWrite | null } {
  const wanted = wantedLedger(lax, key, recordId);
  if (!ledger) {
    // A new record leaves out what LAX has no value for.
    const write = Object.fromEntries(Object.entries(wanted).filter(([, v]) => v !== null));
    return { write, before: null };
  }
  const held = ledgerHeld(ledger);
  const write: ZohoWrite = {};
  const before: ZohoWrite = {};
  for (const [field, value] of Object.entries(wanted)) {
    // A main run whose record is not known yet keeps the ledger's link (written with the record).
    if (field === "Linked_Print_Product_Group" && value === null) continue;
    if (!sameValue(value, held[field])) {
      write[field] = value;
      before[field] = held[field] ?? null;
    }
  }
  return Object.keys(write).length > 0 ? { write, before } : { write: null, before: null };
}

function blockedPlan(
  reasons: MigrationBlock[],
  ids: Partial<Pick<MigrationRunPlan, "printGroupId" | "runRef" | "ledgerKey">> = {},
): MigrationRunPlan {
  return {
    class: "blocked",
    reasons,
    printGroupId: ids.printGroupId ?? null,
    runRef: ids.runRef ?? null,
    ledgerKey: ids.ledgerKey ?? null,
    zohoRecordId: null,
    candidateIds: [],
    differs: [],
    printProductWrite: null,
    printProductBefore: null,
    ledgerWrite: null,
    ledgerBefore: null,
    registerLink: null,
    findings: [],
  };
}

/** What stops LAX naming the run, before Zoho is looked at. */
function blocksOf(lax: MigrationLaxRun, ctx: MigrationRunContext): MigrationBlock[] {
  const blocks: MigrationBlock[] = [];
  if (lax.mainRunsOnOriginal > 1) blocks.push("several_main_runs");
  if (!lax.original.zohoProductId || !lax.original.stockCode) {
    blocks.push("original_not_in_register");
  }
  if (lax.edition === null) blocks.push("edition_not_recorded");
  if (lax.size === null) blocks.push("print_size_not_coded");
  if (lax.paper === null) blocks.push("print_paper_not_coded");
  if (lax.frames.length === 0) blocks.push("frames_not_coded");
  if (ctx.sameSpecAsAnotherRun) blocks.push("same_size_and_paper");
  if (ctx.registerRecordMissing) blocks.push("register_row_record_missing");
  if (lax.role === "companion" && ctx.main && !MIGRATION_SETTLED_CLASSES.includes(ctx.main.class)) {
    blocks.push("main_run_not_settled");
  }
  return blocks;
}

/** A run's identity as LAX derives it: its print group, `LAX_Run_Ref` and ledger key. */
export type MigrationRunKeys = {
  printGroupId: string | null;
  runRef: string | null;
  ledgerKey: string | null;
  /** The original's stock code cannot make a print group (`printCodeForOriginal` refuses it). */
  stockCodeUnusable: boolean;
};

/**
 * The run's print group (from its original's stock code), `LAX_Run_Ref` (from the group, size and
 * paper) and ledger key (`group:` for a main run, `run:` for a companion). A part LAX cannot derive
 * is null; nothing is guessed.
 */
export function migrationRunKeys(lax: MigrationLaxRun): MigrationRunKeys {
  let printGroupId: string | null = null;
  let stockCodeUnusable = false;
  if (lax.original.stockCode) {
    try {
      printGroupId = printCodeForOriginal(lax.original.stockCode);
    } catch (error) {
      if (!(error instanceof StockCodeError)) throw error;
      stockCodeUnusable = true;
    }
  }
  const runRef =
    printGroupId && lax.size && lax.paper ? deriveRunRef(printGroupId, lax.size, lax.paper) : null;
  const ledgerKey =
    runRef && printGroupId
      ? lax.role === "main"
        ? ledgerMirrorKey({ role: "main", printGroupId })
        : ledgerMirrorKey({ role: "companion", runRef })
      : null;
  return { printGroupId, runRef, ledgerKey, stockCodeUnusable };
}

/**
 * Classifies one LAX run against the Zoho records that match it by any key and works out what
 * `--apply` writes. Every rule of 4.2 is here; the caller only gathers the records.
 */
export function classifyMigrationRun(
  lax: MigrationLaxRun,
  ctx: MigrationRunContext,
): MigrationRunPlan {
  const blocks = blocksOf(lax, ctx);
  const keys = migrationRunKeys(lax);
  if (keys.stockCodeUnusable) blocks.push("stock_code_unusable");
  const { printGroupId, runRef, ledgerKey } = keys;
  if (blocks.length > 0 || !printGroupId || !runRef || !ledgerKey) {
    return blockedPlan(blocks.length > 0 ? blocks : ["stock_code_unusable"], {
      printGroupId,
      runRef,
      ledgerKey,
    });
  }

  const candidateIds = ctx.candidates.map((c) => c.id);
  const base = {
    printGroupId,
    runRef,
    ledgerKey,
    candidateIds,
    differs: [] as MigrationDifference[],
    findings: [] as MigrationFinding[],
  };
  if (ctx.candidates.length > 1) {
    return {
      ...blockedPlan([]),
      ...base,
      class: "ambiguous",
      reasons: ["several_zoho_records"],
    };
  }
  const zoho = ctx.candidates[0] ?? null;
  if (zoho && lax.role === "main" && zoho.printGroupId && zoho.printGroupId !== printGroupId) {
    return {
      ...blockedPlan([]),
      ...base,
      class: "ambiguous",
      reasons: ["print_group_id_differs"],
    };
  }
  const mainZohoId = lax.role === "companion" ? (ctx.main?.zohoRecordId ?? null) : null;
  const ids = { printGroupId, runRef };

  if (!zoho) {
    // `lax_only`: a new record with every field LAX knows. A companion's main run link is filled
    // in by the caller when its main run is created in the same apply.
    const write: ZohoWrite = { Name: lax.title };
    for (const pair of [
      ...zohoOwnedPairs(lax, null, mainZohoId),
      ...laxOwnedPairs(lax, null, ids),
    ]) {
      if (!isBlank(pair.lax)) write[pair.field] = pair.lax;
    }
    const ledger = migrationLedgerPlan(lax, ledgerKey, null, ctx.ledger);
    return {
      ...base,
      class: "lax_only",
      reasons: [],
      zohoRecordId: null,
      printProductWrite: write,
      printProductBefore: null,
      ledgerWrite: ledger.write,
      ledgerBefore: ledger.before,
      registerLink: lax.role === "main" && lax.registerZohoId === null ? { printGroupId } : null,
      findings: ctx.ledger ? [] : ["ledger_missing"],
    };
  }

  const write: ZohoWrite = {};
  const before: ZohoWrite = {};
  const differs: MigrationDifference[] = [];
  const findings: MigrationFinding[] = [];
  let filled = false;
  let converted = false;

  if (isBlank(zoho.name)) {
    write.Name = lax.title;
    before.Name = null;
    filled = true;
  } else if (zoho.name !== lax.title) {
    // Zoho has always owned the record name; it reaches the LAX listing after the flip.
    findings.push("zoho_name_differs");
  }

  for (const pair of zohoOwnedPairs(lax, zoho, mainZohoId)) {
    if (isBlank(pair.lax) || sameValue(pair.lax, pair.zoho)) continue;
    if (isBlank(pair.zoho)) {
      write[pair.field] = pair.lax;
      before[pair.field] = null;
      filled = true;
    } else {
      differs.push(pair);
    }
  }
  if (lax.edition?.type === "open") {
    const numbered = numberedFieldsOnOpenRun(zoho);
    if (numbered.length > 0) {
      findings.push("open_group_numbered_fields");
      converted = true;
      for (const pair of numbered) {
        write[pair.field] = null;
        before[pair.field] = pair.zoho;
      }
    }
  }
  for (const pair of laxOwnedPairs(lax, zoho, ids)) {
    if (sameValue(pair.lax, pair.zoho)) continue;
    if (pair.field === "LAX_Run_Ref" && !isBlank(pair.zoho)) {
      // An identity code is never re-derived or taken from Zoho: settled by staff first.
      differs.push(pair);
      continue;
    }
    if (isBlank(pair.lax)) continue;
    write[pair.field] = pair.lax;
    before[pair.field] = pair.zoho;
    if (isBlank(pair.zoho)) filled = true;
  }

  const ledger = migrationLedgerPlan(lax, ledgerKey, zoho.id, ctx.ledger);
  if (!ctx.ledger) {
    findings.push("ledger_missing");
    filled = true;
  } else if (ledger.write && "Total_Edition" in ledger.write && lax.edition?.type === "open") {
    // The open conversion also blanks the ledger's numbered size (blank for an open run, 1.4).
    converted = true;
  }
  const registerLink = lax.role === "main" && lax.registerZohoId === null ? { printGroupId } : null;

  if (differs.length > 0) {
    return {
      ...base,
      class: "matched_differs",
      reasons: [],
      zohoRecordId: zoho.id,
      differs,
      printProductWrite: null,
      printProductBefore: null,
      ledgerWrite: null,
      ledgerBefore: null,
      registerLink: null,
      findings,
    };
  }
  const hasWrite = Object.keys(write).length > 0;
  return {
    ...base,
    class: converted ? "matched_open_convert" : filled ? "matched_fill" : "matched",
    reasons: [],
    zohoRecordId: zoho.id,
    printProductWrite: hasWrite ? write : null,
    printProductBefore: hasWrite ? before : null,
    ledgerWrite: ledger.write,
    ledgerBefore: ledger.before,
    registerLink,
    findings,
  };
}

/** A main run's match keys (4.1): its register row's record, its group id, its original's link. */
export function claimsMainRun(
  zoho: MigrationZohoRun,
  keys: {
    registerZohoId: string | null;
    printGroupId: string | null;
    originalZohoId: string | null;
  },
): boolean {
  if (keys.registerZohoId !== null && zoho.id === keys.registerZohoId) return true;
  if (keys.printGroupId !== null && zoho.printGroupId === keys.printGroupId) return true;
  return (
    keys.originalZohoId !== null &&
    zoho.linkedOriginalArtwork === keys.originalZohoId &&
    runRoleFromZoho(zoho.runRole) === "main" &&
    zoho.runRef === null
  );
}

/**
 * A companion run's keys: its `LAX_Run_Ref`, or a companion record of the same original with the
 * same size and paper (one staff made by hand before the flip).
 */
export function claimsCompanionRun(
  zoho: MigrationZohoRun,
  keys: {
    runRef: string | null;
    originalZohoId: string | null;
    size: string | null;
    paper: string | null;
  },
): boolean {
  if (keys.runRef !== null && zoho.runRef === keys.runRef) return true;
  return (
    keys.originalZohoId !== null &&
    zoho.linkedOriginalArtwork === keys.originalZohoId &&
    runRoleFromZoho(zoho.runRole) === "companion" &&
    zoho.printSize === keys.size &&
    zoho.printPaper === keys.paper
  );
}

/** A count of each class, every class present (0 when none), for the report summary. */
export function migrationClassCounts(
  classes: readonly MigrationClass[],
): Record<MigrationClass, number> {
  const counts = Object.fromEntries(MIGRATION_CLASSES.map((c) => [c, 0])) as Record<
    MigrationClass,
    number
  >;
  for (const c of classes) counts[c] += 1;
  return counts;
}

/** True when the report shows only classes the cut-over may go on with (4.3 step 2). */
export function migrationIsSettled(classes: readonly MigrationClass[]): boolean {
  return classes.every((c) => MIGRATION_SETTLED_CLASSES.includes(c));
}

/** True when a verify pass shows only `matched` (4.3 step 6); `zoho_only` is reported, not a stop. */
export function migrationIsVerified(classes: readonly MigrationClass[]): boolean {
  return classes.every((c) => c === "matched" || c === "zoho_only");
}

/** What Zoho shows of LAX's sync on a record (`LAX_Sync_State`, `LAX_Sync_Issue`). */
export type ZohoSyncShown = { laxSyncState: string | null; laxSyncIssue: string | null };

/**
 * The live inbound sync's write-back to a `Print_Products` run it applied (design 2.2, PR 3b):
 * the LAX-owned fields (identity codes written once, the `LAX_*` limits Zoho's validation rules
 * read) and `LAX_Sync_State` / `LAX_Sync_Issue`, **only where Zoho's value differs**, so a pass
 * over a run already in step writes nothing. The codes and limits are the migration's own
 * (`laxOwnedPairs`), so the cut-over and the live sync can never disagree on a field. A held run
 * gets only the sync state and the issue (nothing else is applied, 3.1).
 */
export function liveRunWriteBack(input: {
  lax: MigrationLaxRun | null;
  zoho: MigrationZohoRun & ZohoSyncShown;
  ids: { printGroupId: string; runRef: string } | null;
  syncState: string;
  syncIssue: string;
}): ZohoWrite | null {
  const { lax, zoho, ids } = input;
  const pairs: FieldPair[] =
    lax && ids
      ? laxOwnedPairs(lax, zoho, ids).filter(
          // `LAX_Run_Ref` is written once and never re-derived (1.3); `Print_Group_ID` likewise.
          (pair) =>
            !(
              (pair.field === "LAX_Run_Ref" || pair.field === "Print_Group_ID") &&
              !isBlank(pair.zoho)
            ),
        )
      : [];
  pairs.push(
    { field: "LAX_Sync_State", lax: input.syncState, zoho: zoho.laxSyncState },
    {
      field: "LAX_Sync_Issue",
      lax: input.syncIssue === "" ? null : input.syncIssue,
      zoho: zoho.laxSyncIssue === "" ? null : zoho.laxSyncIssue,
    },
  );
  const write: ZohoWrite = {};
  for (const pair of pairs) if (!sameValue(pair.lax, pair.zoho)) write[pair.field] = pair.lax;
  return Object.keys(write).length > 0 ? write : null;
}

/** The ledger write of the live sync: the migration's own plan (`migrationLedgerPlan`). */
export const liveLedgerWrite = migrationLedgerPlan;
