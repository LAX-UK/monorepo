import { type CodeRegistry, isRegisteredCollection, isRegisteredMaker } from "./code-registry.js";
import { type ItemType, ZOHO_ITEM_TYPE_VALUES, itemTypeFromZoho } from "./item-type.js";
import {
  EDITION_FIELD_API_NAMES,
  type EditionType,
  type PlanProblem,
  type ZohoEditionFields,
  editionTypeFromZoho,
  planFindings,
} from "./print-run-plan.js";
import { type RunRole, runRoleFromZoho, runSpecDiffersFromRef } from "./print-run.js";
import {
  type PrintAllocationCode,
  type PrintFrameCode,
  isPrintFrameCode,
  isPrintPaperCode,
  isPrintSizeCode,
} from "./print-sku.js";
import { parseStockCode } from "./stock-code.js";

/**
 * Holds: a Zoho value LAX cannot apply. LAX keeps its last applied value, records one hold per
 * record, field and reason, and tells staff in Zoho (`LAX_Sync_State` = `Held`, every reason in
 * `LAX_Sync_Issue`). Most of these are refused at entry by Zoho validation rules first; the hold is
 * the backstop for what Zoho cannot check (state that lives only in LAX), a limit that moved
 * between LAX's last write and the save, and edits by profiles that bypass the rules.
 *
 * Everything here is pure: the caller reads the Zoho record and the LAX state, and stores and
 * re-checks the holds.
 */

/**
 * What a hold waits for before LAX re-checks it. Most wait for a Zoho edit; some clear by
 * themselves when LAX state changes (a basket closes, a reservation completes, the original's
 * register entry is created).
 */
export const HOLD_WAITS_FOR = [
  "zoho_edit",
  "basket_closed",
  "original_in_register",
  "reservation_done",
  // Bid items: an Administrator clears the restricted material in LAX (PR 5).
  "restricted_material_cleared",
] as const;
export type HoldWaitsFor = (typeof HOLD_WAITS_FOR)[number];

export const HOLD_REASONS = [
  // Print runs: the plan on its own (rule 6).
  "numbered_plan_missing",
  "numbered_plan_not_whole",
  "allocations_do_not_add_up",
  "open_plan_filled",
  "open_ratio_invalid",
  "open_ratio_all_zero",
  // Print runs: against LAX's limits and locks.
  "edition_below_allocated",
  "allocation_below_allocated",
  "edition_raised_after_first_sale",
  "edition_type_locked",
  "run_link_locked",
  "print_spec_locked",
  "base_price_below_floor",
  "base_price_missing",
  // Print runs: state only LAX can see.
  "original_link_missing",
  "original_not_in_register",
  "frame_in_use",
  "run_spec_taken",
  "companion_main_run_missing",
  "companion_main_run_mismatch",
  "original_has_several_main_runs",
  "run_deleted_with_sales",
  // lax shop's own run rules refused the change (live sync, PR 3b).
  "lax_shop_refused",
  // Products.
  "stock_code_part_locked",
  "stock_code_typed",
  "identity_code_conflict",
  "collection_code_missing",
  "item_type_locked",
  "restricted_material",
  // Any picklist value that is not in the LAX list.
  "unknown_code",
] as const;
export type HoldReason = (typeof HOLD_REASONS)[number];

export type CatalogueHold = {
  /** The Zoho field API name the hold is about (`record` for the record itself). */
  field: string;
  reason: HoldReason;
  /** What Zoho says. */
  zohoValue: unknown;
  /** What LAX keeps using while the hold is open. */
  laxValue: unknown;
  waitsFor: HoldWaitsFor;
  /** One line for `LAX_Sync_Issue` and the hold card: what Zoho says, what LAX keeps, what to change. */
  message: string;
};

function hold(
  field: string,
  reason: HoldReason,
  zohoValue: unknown,
  laxValue: unknown,
  message: string,
  waitsFor: HoldWaitsFor = "zoho_edit",
): CatalogueHold {
  return { field, reason, zohoValue, laxValue, waitsFor, message };
}

const show = (value: unknown): string =>
  value === null || value === undefined || value === "" ? "blank" : String(value);

/** The key a hold is stored under: one open hold per record, field, reason and value. */
export function holdKey(h: Pick<CatalogueHold, "field" | "reason" | "zohoValue">): string {
  return `${h.field}:${h.reason}:${JSON.stringify(h.zohoValue ?? null)}`;
}

function distinct(holds: CatalogueHold[]): CatalogueHold[] {
  const seen = new Set<string>();
  return holds.filter((h) => {
    const key = holdKey(h);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/* ------------------------------------------------------------------------------------------ */
/* Print runs (`Print_Products`)                                                               */
/* ------------------------------------------------------------------------------------------ */

/** A `Print_Products` record as Zoho sends it. */
export type PrintRunRecord = ZohoEditionFields & {
  linkedOriginalArtwork: string | null;
  runRole: string | null;
  mainPrintRun: string | null;
  printSize: string | null;
  printPaper: string | null;
  framesOffered: readonly string[];
  basePricePence: number | null;
};

/** The values LAX applied last for a run that has a register row. */
export type AppliedPrintRun = {
  linkedOriginalArtwork: string;
  runRole: RunRole;
  mainPrintRun: string | null;
  editionType: EditionType;
  /** Numbered runs only: the edition size LAX is using. */
  totalEditionQuantity: number | null;
  printSize: string;
  printPaper: string;
  framesOffered: readonly PrintFrameCode[];
};

/** Something in LAX that still uses a frame. */
export type FrameUse = {
  frame: PrintFrameCode;
  by: "open_basket" | "reservation" | "authorised_edition";
};

/** Another `Print_Products` record linked to the same original. */
export type SiblingRun = {
  zohoId: string;
  role: RunRole;
  printSize: string | null;
  printPaper: string | null;
};

export type PrintRunLaxState = {
  /** Null on the run's first import (no register row yet). */
  applied: AppliedPrintRun | null;
  /** The `LAX_Run_Ref` LAX wrote, or null before the first import. Never re-derived. */
  runRef: string | null;
  originalInRegister: boolean;
  firstSaleAt: Date | null;
  highestNumberAllocated: number;
  /** Prints of each holder already reserved or sold (`LAX_Allocated_*`). */
  allocated: Record<PrintAllocationCode, number>;
  priceFloorPence: number | null;
  /**
   * The price lax shop's listing sells the prints at, or null when it has none (or no listing).
   * Optional: absent reads as none.
   */
  laxPricePence?: number | null;
  framesInUse: readonly FrameUse[];
  /** The other runs of the same original, from Zoho and the register. */
  siblingRuns: readonly SiblingRun[];
};

const PLAN_PROBLEM_MESSAGES: Record<Exclude<PlanProblem, "unknown_edition_type">, string> = {
  numbered_plan_missing: "is required for a numbered edition. Fill it in.",
  numbered_plan_not_whole: "must be a whole number, 0 or more.",
  allocations_do_not_add_up:
    "does not equal Collector_Allocation + Artist_Allocation + LAX_Allocation. Make them add up.",
  open_plan_filled: "is for numbered editions only. Leave it blank on an open edition.",
  open_ratio_invalid: "must be a whole number, 0 or more.",
  open_ratio_all_zero: "and the other two ratio parts are all 0. Give at least one part above 0.",
};

const ALLOCATION_FIELDS: readonly {
  key: "collectorAllocation" | "artistAllocation" | "laxAllocation";
  bucket: PrintAllocationCode;
}[] = [
  { key: "collectorAllocation", bucket: "COL" },
  { key: "artistAllocation", bucket: "ART" },
  { key: "laxAllocation", bucket: "LAX" },
];

function unknownCodeHolds(
  record: PrintRunRecord,
  applied: AppliedPrintRun | null,
): CatalogueHold[] {
  const holds: CatalogueHold[] = [];
  const unknown = (field: string, value: unknown, laxValue: unknown) =>
    holds.push(
      hold(
        field,
        "unknown_code",
        value,
        laxValue,
        `${field} ${show(value)} is not one LAX knows. LAX keeps ${show(laxValue)}. Choose a value from the list.`,
      ),
    );
  if (editionTypeFromZoho(record.editionType) === null) {
    unknown("Edition_Type", record.editionType, applied?.editionType);
  }
  if (runRoleFromZoho(record.runRole) === null)
    unknown("Run_Role", record.runRole, applied?.runRole);
  if (record.printSize === null || !isPrintSizeCode(record.printSize)) {
    unknown("Print_Size", record.printSize, applied?.printSize);
  }
  if (record.printPaper === null || !isPrintPaperCode(record.printPaper)) {
    unknown("Print_Paper", record.printPaper, applied?.printPaper);
  }
  for (const frame of record.framesOffered) {
    if (!isPrintFrameCode(frame))
      unknown("Frames_Offered", frame, applied?.framesOffered.join(", "));
  }
  return holds;
}

function planHolds(record: PrintRunRecord, applied: AppliedPrintRun | null): CatalogueHold[] {
  return planFindings(record).flatMap(({ field, problem }) => {
    if (problem === "unknown_edition_type") return []; // reported as unknown_code
    const apiName = EDITION_FIELD_API_NAMES[field];
    const laxValue = field === "totalEditionQuantity" ? applied?.totalEditionQuantity : undefined;
    return [
      hold(
        apiName,
        problem,
        record[field],
        laxValue ?? null,
        `${apiName} ${show(record[field])} ${PLAN_PROBLEM_MESSAGES[problem]}`,
      ),
    ];
  });
}

function numberedLimitHolds(record: PrintRunRecord, state: PrintRunLaxState): CatalogueHold[] {
  const holds: CatalogueHold[] = [];
  const total = record.totalEditionQuantity;
  const appliedTotal = state.applied?.totalEditionQuantity ?? null;
  if (total !== null && total < state.highestNumberAllocated) {
    holds.push(
      hold(
        "Total_Edition_Quantity",
        "edition_below_allocated",
        total,
        appliedTotal,
        `Edition size ${total} is below the ${state.highestNumberAllocated} numbers already allocated. LAX keeps ${show(appliedTotal)}. Change Total_Edition_Quantity to ${state.highestNumberAllocated} or more.`,
      ),
    );
  }
  if (
    total !== null &&
    state.firstSaleAt !== null &&
    state.applied?.editionType === "numbered" &&
    appliedTotal !== null &&
    total > appliedTotal
  ) {
    holds.push(
      hold(
        "Total_Edition_Quantity",
        "edition_raised_after_first_sale",
        total,
        appliedTotal,
        `This edition has sold prints, so its size cannot be raised to ${total}. LAX keeps ${appliedTotal}. Change Total_Edition_Quantity back to ${appliedTotal} or lower.`,
      ),
    );
  }
  for (const { key, bucket } of ALLOCATION_FIELDS) {
    const value = record[key];
    const floor = state.allocated[bucket];
    if (value !== null && value < floor) {
      const apiName = EDITION_FIELD_API_NAMES[key];
      holds.push(
        hold(
          apiName,
          "allocation_below_allocated",
          value,
          floor,
          `${apiName} ${value} is below the ${floor} ${bucket} prints already reserved or sold. Change it to ${floor} or more.`,
        ),
      );
    }
  }
  return holds;
}

function lockedFieldHolds(record: PrintRunRecord, state: PrintRunLaxState): CatalogueHold[] {
  const { applied } = state;
  if (!applied) return [];
  const holds: CatalogueHold[] = [];
  const type = editionTypeFromZoho(record.editionType);
  if (state.firstSaleAt !== null && type !== null && type !== applied.editionType) {
    holds.push(
      hold(
        "Edition_Type",
        "edition_type_locked",
        record.editionType,
        applied.editionType,
        `This edition has sold prints, so its type cannot change. LAX keeps ${applied.editionType}. Change Edition_Type back.`,
      ),
    );
  }
  const links: readonly [string, unknown, unknown][] = [
    ["Linked_Original_Artwork", record.linkedOriginalArtwork, applied.linkedOriginalArtwork],
    ["Run_Role", runRoleFromZoho(record.runRole) ?? record.runRole, applied.runRole],
    ["Main_Print_Run", record.mainPrintRun, applied.mainPrintRun],
  ];
  const companion = runRoleFromZoho(record.runRole) === "companion";
  for (const [field, zohoValue, laxValue] of links) {
    if (zohoValue === laxValue) continue;
    if (field === "Run_Role" && runRoleFromZoho(record.runRole) === null) continue; // unknown_code
    // A blanked link is one hold, not two: original_link_missing / companion_main_run_missing say it.
    if (field === "Linked_Original_Artwork" && zohoValue === null) continue;
    if (field === "Main_Print_Run" && zohoValue === null && companion) continue;
    holds.push(
      hold(
        field,
        "run_link_locked",
        zohoValue,
        laxValue,
        `${field} cannot change once the run is in LAX. LAX keeps ${show(laxValue)}. Change it back, or create a new run.`,
      ),
    );
  }
  if (state.runRef !== null && record.printSize !== null && record.printPaper !== null) {
    if (runSpecDiffersFromRef(state.runRef, record.printSize, record.printPaper)) {
      const specs: readonly [string, string, string][] = [
        ["Print_Size", record.printSize, applied.printSize],
        ["Print_Paper", record.printPaper, applied.printPaper],
      ];
      for (const [field, zohoValue, laxValue] of specs) {
        if (zohoValue === laxValue) continue;
        holds.push(
          hold(
            field,
            "print_spec_locked",
            zohoValue,
            laxValue,
            `${field} cannot change once the run has its reference ${state.runRef}. LAX keeps ${laxValue}. Change it back; another size or paper is a new companion run.`,
          ),
        );
      }
    }
  }
  return holds;
}

const FRAME_USE_WAIT: Record<FrameUse["by"], HoldWaitsFor> = {
  open_basket: "basket_closed",
  reservation: "reservation_done",
  authorised_edition: "zoho_edit",
};
const FRAME_USE_WORDS: Record<FrameUse["by"], string> = {
  authorised_edition: "an unsold edition authorised with it",
  reservation: "a reservation",
  open_basket: "an open basket",
};
/** When several things use a frame, the hold waits for the one that lasts longest. */
const FRAME_USE_ORDER: readonly FrameUse["by"][] = [
  "authorised_edition",
  "reservation",
  "open_basket",
];

function frameHolds(record: PrintRunRecord, state: PrintRunLaxState): CatalogueHold[] {
  if (!state.applied) return [];
  const offered = new Set(record.framesOffered);
  return state.applied.framesOffered
    .filter((frame) => !offered.has(frame))
    .flatMap((frame) => {
      const uses = new Set(state.framesInUse.filter((u) => u.frame === frame).map((u) => u.by));
      const by = FRAME_USE_ORDER.find((use) => uses.has(use));
      if (!by) return [];
      const usedBy = FRAME_USE_ORDER.filter((use) => uses.has(use))
        .map((use) => FRAME_USE_WORDS[use])
        .join(" and ");
      const clears =
        by === "authorised_edition"
          ? `Add ${frame} back to Frames_Offered.`
          : "Clears by itself when it is no longer in use.";
      return [
        hold(
          "Frames_Offered",
          "frame_in_use",
          `${frame} removed`,
          frame,
          `Frame ${frame} was removed but is still used by ${usedBy}. LAX keeps offering it for those only. ${clears}`,
          FRAME_USE_WAIT[by],
        ),
      ];
    });
}

function siblingHolds(record: PrintRunRecord, state: PrintRunLaxState): CatalogueHold[] {
  const holds: CatalogueHold[] = [];
  const role = runRoleFromZoho(record.runRole);
  const mainSibling = state.siblingRuns.find((s) => s.role === "main");
  if (role === "main" && mainSibling) {
    holds.push(
      hold(
        "Run_Role",
        "original_has_several_main_runs",
        record.runRole ?? "Main",
        state.applied?.runRole ?? null,
        "The original already has a main run. Set Run_Role to Companion and choose Main_Print_Run.",
      ),
    );
  }
  if (role === "companion") {
    if (record.mainPrintRun === null) {
      holds.push(
        hold(
          "Main_Print_Run",
          "companion_main_run_missing",
          null,
          state.applied?.mainPrintRun ?? null,
          "A companion run needs Main_Print_Run. Choose the main run of the same original.",
        ),
      );
    } else if (!mainSibling || mainSibling.zohoId !== record.mainPrintRun) {
      holds.push(
        hold(
          "Main_Print_Run",
          "companion_main_run_mismatch",
          record.mainPrintRun,
          state.applied?.mainPrintRun ?? null,
          "Main_Print_Run is not the main run of this original. Choose the original's main run.",
        ),
      );
    }
  }
  const taken =
    record.printSize !== null &&
    record.printPaper !== null &&
    state.siblingRuns.some(
      (s) => s.printSize === record.printSize && s.printPaper === record.printPaper,
    );
  if (taken) {
    const spec = `${record.printSize} ${record.printPaper}`;
    holds.push(
      hold(
        "Print_Size",
        "run_spec_taken",
        spec,
        state.applied ? `${state.applied.printSize} ${state.applied.printPaper}` : null,
        `Another run of this original is already ${spec}. Choose another size or paper.`,
      ),
    );
  }
  return holds;
}

function originalHolds(record: PrintRunRecord, state: PrintRunLaxState): CatalogueHold[] {
  if (record.linkedOriginalArtwork === null) {
    return [
      hold(
        "Linked_Original_Artwork",
        "original_link_missing",
        null,
        state.applied?.linkedOriginalArtwork ?? null,
        "Linked_Original_Artwork is blank. Choose the original this run is printed from.",
      ),
    ];
  }
  if (state.originalInRegister) return [];
  return [
    hold(
      "Linked_Original_Artwork",
      "original_not_in_register",
      record.linkedOriginalArtwork,
      state.applied?.linkedOriginalArtwork ?? null,
      "The original is not in the LAX register yet. Clears by itself when the original arrives.",
      "original_in_register",
    ),
  ];
}

function priceHolds(record: PrintRunRecord, state: PrintRunLaxState): CatalogueHold[] {
  const floor = state.priceFloorPence;
  const price = record.basePricePence;
  const laxPrice = state.laxPricePence ?? null;
  // A blank Base_Price would clear the price of prints LAX already offers (priced, or sold).
  if (price === null && (laxPrice !== null || state.firstSaleAt !== null)) {
    return [
      hold(
        "Base_Price",
        "base_price_missing",
        null,
        laxPrice,
        "Base_Price is blank, but LAX already offers these prints at a price. Fill in Base_Price.",
      ),
    ];
  }
  if (floor === null || price === null || price >= floor) return [];
  return [
    hold(
      "Base_Price",
      "base_price_below_floor",
      price,
      floor,
      "Base_Price is below the artist's price floor (LAX_Price_Floor). Raise it to the floor or more.",
    ),
  ];
}

/**
 * Every hold on a `Print_Products` record: the plan on its own (numbered counts or open ratio
 * parts), LAX's limits (not below the numbers allocated, no raise of a numbered size after the
 * first sale, allocations not below what each holder has, price not below the floor and not
 * blanked once the prints are priced or sold), the locks
 * (type after the first sale, original link, role and main run once in LAX, size and paper once
 * `LAX_Run_Ref` is written), and what only LAX can see (original not yet in the register, a
 * removed frame still in use, a duplicate size and paper, a wrong or second main run, unknown
 * codes). Empty when LAX can apply the record.
 *
 * Not holds: a raise of a numbered size before the first sale (LAX creates the extra prints), a
 * lower numbered size down to the highest number allocated, and a lower open ratio part
 * (including `Open_Ratio_Collector`), which starts a new ratio period.
 */
export function printRunHolds(record: PrintRunRecord, state: PrintRunLaxState): CatalogueHold[] {
  const type = editionTypeFromZoho(record.editionType);
  return distinct([
    ...unknownCodeHolds(record, state.applied),
    ...planHolds(record, state.applied),
    ...(type === "numbered" ? numberedLimitHolds(record, state) : []),
    ...lockedFieldHolds(record, state),
    ...originalHolds(record, state),
    ...siblingHolds(record, state),
    ...frameHolds(record, state),
    ...priceHolds(record, state),
  ]);
}

/**
 * The hold for a `Print_Products` record deleted in Zoho. A run with editions or orders is held
 * (nothing deleted in LAX, listing withdrawn); a run without any needs no hold.
 */
export function deletedPrintRunHolds(state: { hasEditionsOrOrders: boolean }): CatalogueHold[] {
  if (!state.hasEditionsOrOrders) return [];
  return [
    hold(
      "record",
      "run_deleted_with_sales",
      "deleted",
      "kept",
      "This run was deleted in Zoho but has editions or orders in LAX. LAX keeps it and has withdrawn it from sale. Restore it from the Zoho recycle bin.",
    ),
  ];
}

/**
 * The hold for a run lax shop refused to change (its run rules: for example a numbered plan once
 * prints have been offered). LAX keeps the listing as it is and says why; nothing is overwritten.
 */
export function laxShopRefusedHold(input: {
  field: string;
  zohoValue: unknown;
  laxValue: unknown;
  message: string;
}): CatalogueHold {
  return hold(
    input.field,
    "lax_shop_refused",
    input.zohoValue,
    input.laxValue,
    `lax shop cannot apply this: ${input.message} LAX keeps its current values. Change it back in Zoho, or ask a Print manager.`,
  );
}

/* ------------------------------------------------------------------------------------------ */
/* Products (originals and Bid items)                                                          */
/* ------------------------------------------------------------------------------------------ */

export const RESTRICTED_MATERIAL_VALUES = [
  "None",
  "Ivory",
  "Tortoiseshell",
  "Other CITES",
  "Unknown",
] as const;
export type RestrictedMaterial = (typeof RESTRICTED_MATERIAL_VALUES)[number];

/** A `Products` record as Zoho sends it, the fields the holds read. */
export type ProductRecord = {
  itemType: string | null;
  /** The `Artist` lookup's record id. */
  artistZohoId: string | null;
  collectionCode: string | null;
  makerCode: string | null;
  referenceStockCode: string | null;
  restrictedMaterial: string | null;
};

export type ProductLaxState = {
  /** What LAX applied last, or null for a Product not yet in the register. */
  applied: {
    itemType: ItemType;
    artistZohoId: string | null;
    collectionCode: string | null;
    /** The stock code in the register, or null while LAX has not issued it. */
    stockCode: string | null;
  } | null;
  /** True once LAX issues stock codes (after the switch): a typed code on a new Product is held. */
  laxIssuesStockCodes: boolean;
  /** The registry code of the record's artist, or null when the artist has none. */
  artistCode: string | null;
  registry: CodeRegistry;
  /** True once a Bid lot was created for the item. */
  lotCreated: boolean;
  /** The `Restricted_Material` value an Administrator cleared, or null. */
  restrictedMaterialCleared: string | null;
};

const blank = (value: string | null): boolean => value === null || value.trim() === "";
/** A picklist or code value as LAX compares it: trimmed, and null when blank. */
const trimmed = (value: string | null): string | null =>
  blank(value) ? null : (value as string).trim();

/** The collection segment of the stock code already issued, or null when none is issued or legible. */
function issuedCollection(state: ProductLaxState): string | null {
  const stockCode = state.applied?.stockCode ?? null;
  return stockCode === null ? null : (parseStockCode(stockCode)?.second ?? null);
}

function collectionHolds(record: ProductRecord, state: ProductLaxState): CatalogueHold[] {
  const holds: CatalogueHold[] = [];
  const code = trimmed(record.collectionCode);
  const issued = issuedCollection(state);
  const laxValue = state.applied?.collectionCode ?? null;
  // Once a code is issued, the collection is its segment: the stock-code part lock compares the
  // value with that segment, so the registry is checked only before a code is issued.
  if (
    code !== null &&
    issued === null &&
    (state.artistCode === null || !isRegisteredCollection(state.registry, state.artistCode, code))
  ) {
    const why =
      state.artistCode !== null
        ? `Collection_Code ${code} is not in the LAX collection registry for this artist. Choose one from the list.`
        : blank(record.artistZohoId)
          ? `Collection_Code ${code} cannot be checked: the original has no Artist. Choose the artist first.`
          : `Collection_Code ${code} cannot be checked: the artist has no code in the LAX artist registry yet. Ask an Administrator to add it.`;
    holds.push(
      hold(
        "Collection_Code",
        "unknown_code",
        code,
        laxValue,
        `${why} LAX keeps ${show(laxValue)}.`,
      ),
    );
  }
  const needsIssue =
    state.laxIssuesStockCodes &&
    (state.applied === null || state.applied.stockCode === null) &&
    blank(record.referenceStockCode);
  if (needsIssue && code === null) {
    holds.push(
      hold(
        "Collection_Code",
        "collection_code_missing",
        null,
        null,
        "LAX needs Collection_Code to issue the stock code. Choose the collection.",
      ),
    );
  }
  return holds;
}

/**
 * The parts of an issued stock code cannot change. `Artist` is compared with the artist LAX
 * applied. `Collection_Code` is compared with the collection segment of the code already issued
 * (`LAX-ORI-MP-GAC-24-0001` → `GAC`), not with a value LAX copied: the field is new, so it is blank
 * on every original issued before it existed. Blank is "not filled in yet", never a hold; the
 * segment itself is fine; only a different value is held.
 */
function stockCodePartHolds(record: ProductRecord, state: ProductLaxState): CatalogueHold[] {
  const applied = state.applied;
  if (!applied || applied.stockCode === null) return [];
  const holds: CatalogueHold[] = [];
  // The stock code is the record's identity once issued: Zoho never changes it (design 3.1).
  const typed = trimmed(record.referenceStockCode);
  if (typed !== null && typed !== applied.stockCode) {
    holds.push(
      hold(
        "Reference_Stock_Code",
        "identity_code_conflict",
        typed,
        applied.stockCode,
        `The stock code ${applied.stockCode} is issued by LAX and cannot change in Zoho. LAX keeps ${applied.stockCode}. Change it back.`,
      ),
    );
  }
  const locked = (field: string, zohoValue: string | null, laxValue: string | null) =>
    hold(
      field,
      "stock_code_part_locked",
      zohoValue,
      laxValue,
      `${field} cannot change once the stock code ${applied.stockCode} is issued. LAX keeps ${show(laxValue)}. Change it back.`,
    );
  if ((record.artistZohoId ?? null) !== (applied.artistZohoId ?? null)) {
    holds.push(locked("Artist", record.artistZohoId, applied.artistZohoId));
  }
  const code = trimmed(record.collectionCode);
  const segment = issuedCollection(state) ?? trimmed(applied.collectionCode);
  if (code !== null && segment !== null && code !== segment) {
    holds.push(
      hold(
        "Collection_Code",
        "stock_code_part_locked",
        code,
        segment,
        `Collection_Code ${code} does not match the collection ${segment} in stock code ${applied.stockCode}, which cannot change. LAX keeps ${segment}. Change Collection_Code to ${segment}.`,
      ),
    );
  }
  return holds;
}

/**
 * A Bid item's issued code is its identity too (`LAX-OBJ-WAT-ROL-26-0001`): the code itself and its
 * maker segment never change. Blank `Maker_Code` or the segment itself is fine (a code issued under
 * `GEN` stays `GEN` when the maker is learnt later); any other maker code is held.
 */
function bidStockCodeHolds(record: ProductRecord, state: ProductLaxState): CatalogueHold[] {
  const stockCode = state.applied?.stockCode ?? null;
  if (stockCode === null) return [];
  const holds: CatalogueHold[] = [];
  const typed = trimmed(record.referenceStockCode);
  if (typed !== null && typed !== stockCode) {
    holds.push(
      hold(
        "Reference_Stock_Code",
        "identity_code_conflict",
        typed,
        stockCode,
        `The stock code ${stockCode} is issued by LAX and cannot change in Zoho. LAX keeps ${stockCode}. Change it back.`,
      ),
    );
  }
  const parts = parseStockCode(stockCode);
  const maker = trimmed(record.makerCode);
  if (parts?.kind === "object" && maker !== null && maker !== parts.second) {
    holds.push(
      hold(
        "Maker_Code",
        "stock_code_part_locked",
        maker,
        parts.second,
        `Maker_Code ${maker} does not match the maker ${parts.second} in stock code ${stockCode}, which cannot change. LAX keeps ${parts.second}. Change Maker_Code back, or leave it blank.`,
      ),
    );
  }
  return holds;
}

function bidItemHolds(record: ProductRecord, state: ProductLaxState): CatalogueHold[] {
  const holds: CatalogueHold[] = [...bidStockCodeHolds(record, state)];
  const maker = trimmed(record.makerCode);
  if (maker !== null && !isRegisteredMaker(state.registry, maker)) {
    holds.push(
      hold(
        "Maker_Code",
        "unknown_code",
        maker,
        null,
        `Maker_Code ${maker} is not in the LAX maker registry. Choose one from the list, or leave it blank.`,
      ),
    );
  }
  const material = trimmed(record.restrictedMaterial);
  const known =
    material !== null && (RESTRICTED_MATERIAL_VALUES as readonly string[]).includes(material);
  if (material === null) {
    holds.push(
      hold(
        "Restricted_Material",
        "restricted_material",
        null,
        state.restrictedMaterialCleared,
        "Restricted_Material is blank. Choose a Restricted_Material value (None if none).",
      ),
    );
  } else if (!known) {
    holds.push(
      hold(
        "Restricted_Material",
        "unknown_code",
        material,
        null,
        `Restricted_Material ${material} is not one LAX knows. Choose a value from the list.`,
      ),
    );
  } else if (material !== "None" && state.restrictedMaterialCleared !== material) {
    holds.push(
      hold(
        "Restricted_Material",
        "restricted_material",
        material,
        state.restrictedMaterialCleared,
        `Restricted_Material is ${material}. It cannot be offered at auction until an Administrator clears it in LAX.`,
        "restricted_material_cleared",
      ),
    );
  }
  return holds;
}

/**
 * Every hold on a `Products` record: an unknown `Item_Type`, `Collection_Code` or `Maker_Code`;
 * `Item_Type` changed after a lot was created; `Artist` or `Collection_Code` changed once the stock
 * code is issued; a stock code typed on a new Product once LAX issues them; no collection to issue
 * a code under; `Restricted_Material` not `None` and not cleared for its current value (a clearance
 * lapses when the value changes). Empty when LAX can apply the record.
 */
export function productHolds(record: ProductRecord, state: ProductLaxState): CatalogueHold[] {
  const holds: CatalogueHold[] = [];
  const parsed = itemTypeFromZoho(record.itemType);
  const applied = state.applied;
  if (parsed === null) {
    holds.push(
      hold(
        "Item_Type",
        "unknown_code",
        record.itemType,
        applied?.itemType ?? null,
        `Item_Type ${record.itemType} is not one LAX knows. Choose a value from the list.`,
      ),
    );
  } else if (applied && (parsed === "artwork") !== (applied.itemType === "artwork")) {
    // The register kind (original or Bid item) and its stock code (ORI or OBJ) follow from the
    // item type when LAX issues the code, and an issued code never changes.
    const kept = ZOHO_ITEM_TYPE_VALUES[applied.itemType];
    holds.push(
      hold(
        "Item_Type",
        "item_type_locked",
        record.itemType,
        kept,
        `Item_Type cannot change between Artwork and a Bid item once LAX has issued the stock code. LAX keeps ${kept}. Change it back.`,
      ),
    );
  } else if (applied && state.lotCreated && parsed !== applied.itemType) {
    holds.push(
      hold(
        "Item_Type",
        "item_type_locked",
        record.itemType,
        ZOHO_ITEM_TYPE_VALUES[applied.itemType],
        `Item_Type cannot change once a lot is created. LAX keeps ${ZOHO_ITEM_TYPE_VALUES[applied.itemType]}. Change it back.`,
      ),
    );
  }
  if (applied === null && state.laxIssuesStockCodes && !blank(record.referenceStockCode)) {
    holds.push(
      hold(
        "Reference_Stock_Code",
        "stock_code_typed",
        record.referenceStockCode,
        null,
        "Leave the stock code blank. LAX issues it.",
      ),
    );
  }
  const type = parsed ?? applied?.itemType ?? null;
  if (type === "artwork") {
    holds.push(...collectionHolds(record, state), ...stockCodePartHolds(record, state));
  } else if (type !== null) {
    holds.push(...bidItemHolds(record, state));
  }
  return distinct(holds);
}

/**
 * Whether a hold stops LAX applying the record. Restricted material does not: the item is still
 * registered and kept up to date, and only "Offer at auction" waits for the clearance (flow 2.4).
 */
export function holdBlocksApply(h: Pick<CatalogueHold, "reason">): boolean {
  return h.reason !== "restricted_material";
}

/* ------------------------------------------------------------------------------------------ */
/* What Zoho shows                                                                             */
/* ------------------------------------------------------------------------------------------ */

/** The `LAX_Sync_State` picklist values. */
export const LAX_SYNC_STATES = {
  waiting: "Waiting for LAX",
  applied: "Applied",
  held: "Held",
} as const;
export type LaxSyncState = (typeof LAX_SYNC_STATES)[keyof typeof LAX_SYNC_STATES];

/**
 * `LAX_Sync_State`: `Held` while any hold is open, `Waiting for LAX` while a saved change has not
 * been taken yet, `Applied` otherwise.
 */
export function laxSyncState(
  holds: readonly CatalogueHold[],
  context: { pending: boolean },
): LaxSyncState {
  if (holds.length > 0) return LAX_SYNC_STATES.held;
  return context.pending ? LAX_SYNC_STATES.waiting : LAX_SYNC_STATES.applied;
}

/** `LAX_Sync_Issue`: every open hold's message, one per line; empty when nothing is held. */
export function laxSyncIssue(holds: readonly CatalogueHold[]): string {
  return distinct([...holds])
    .map((h) => h.message)
    .join("\n");
}

/** The holds a LAX-side change should re-check (for example every hold waiting for a basket). */
export function holdsWaitingFor(
  holds: readonly CatalogueHold[],
  waitsFor: HoldWaitsFor,
): CatalogueHold[] {
  return holds.filter((h) => h.waitsFor === waitsFor);
}
