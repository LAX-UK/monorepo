import {
  PRINT_ALLOCATION_CODES,
  type PrintFrameCode,
  type PrintPaperCode,
  type PrintSizeCode,
  buildPrintSku,
  isPrintFrameCode,
  isPrintPaperCode,
  isPrintSizeCode,
  parsePrintSku,
} from "./print-sku.js";
import { parseStockCode } from "./stock-code.js";

/**
 * A print run is one physical specification of an original: one size, one paper, one price.
 * The first run of an original is its **main** run (the print group, `Print_Group_ID`); another
 * size or paper of the same image is a **companion** run linked to the main one.
 */

export const RUN_ROLES = ["main", "companion"] as const;
export type RunRole = (typeof RUN_ROLES)[number];

/** The `Run_Role` picklist values in Zoho. */
export const ZOHO_RUN_ROLE_VALUES = {
  main: "Main",
  companion: "Companion",
} as const satisfies Record<RunRole, string>;

/** The run role for a Zoho `Run_Role` value: blank is `main` (the default), unknown is null. */
export function runRoleFromZoho(value: string | null | undefined): RunRole | null {
  const trimmed = value?.trim() ?? "";
  if (trimmed === "") return "main";
  return RUN_ROLES.find((role) => ZOHO_RUN_ROLE_VALUES[role] === trimmed) ?? null;
}

function samePrintGroup(a: string, b: string): boolean {
  const left = parseStockCode(a);
  const right = parseStockCode(b);
  if (!left || !right || left.kind !== "print" || right.kind !== "print") return false;
  return (
    left.artist === right.artist &&
    left.second === right.second &&
    left.year === right.year &&
    left.number === right.number
  );
}

/**
 * `LAX_Run_Ref`: `<Print_Group_ID>-<SIZE>-<PAPER>`, for example `LAX-PRT-MP-GAC-26-0037-A2-COT`,
 * for main and companion runs alike (a companion uses its main run's print group ID). It is the SKU
 * without frame and holder, so no new number is issued. Null when any part is not a valid code.
 * Legacy `PRI` group codes are written as `PRT`, as in the SKU.
 */
export function deriveRunRef(printGroupId: string, size: string, paper: string): string | null {
  const sku = buildPrintSku({
    groupCode: printGroupId,
    size,
    paper,
    frame: "UNF",
    allocation: "LAX",
  });
  return sku === null ? null : sku.slice(0, -"-UNF-LAX".length);
}

export type RunRefSubject = {
  /** The `LAX_Run_Ref` already written, or null on the run's first import. */
  runRef: string | null;
  /** The main run's print group ID. */
  printGroupId: string;
  size: string;
  paper: string;
};

/**
 * The run's `LAX_Run_Ref`. Written once, on the run's first import, and never re-derived: when a
 * reference exists it is returned unchanged whatever size or paper the record now shows (a change
 * of either is a hold, `print_spec_locked`), so the companion ledger key never moves.
 */
export function runRefFor(run: RunRefSubject): string | null {
  return run.runRef ?? deriveRunRef(run.printGroupId, run.size, run.paper);
}

/**
 * True when the record's size or paper no longer match the reference LAX wrote. The reference
 * itself is not changed; the caller raises the `print_spec_locked` hold.
 */
export function runSpecDiffersFromRef(runRef: string, size: string, paper: string): boolean {
  const parts = parsePrintSku(`${runRef}-UNF-LAX`);
  return parts === null || parts.size !== size || parts.paper !== paper;
}

/**
 * The `Edition_Ledgers.LAX_Mirror_Key` of a run: `group:{Print_Group_ID}` for a main run,
 * `run:{LAX_Run_Ref}` for a companion.
 */
export function ledgerMirrorKey(
  run: { role: "main"; printGroupId: string } | { role: "companion"; runRef: string },
): string {
  return run.role === "main" ? `group:${run.printGroupId}` : `run:${run.runRef}`;
}

/** What Zoho says a run may be sold as: its one size and paper and the frames it offers. */
export type RunOffer = {
  /** The main run's print group ID (also for a companion run). */
  printGroupId: string;
  size: PrintSizeCode;
  paper: PrintPaperCode;
  frames: readonly PrintFrameCode[];
};

export const SKU_OFFER_REFUSALS = [
  "not_a_sku",
  "other_print_group",
  "size_not_offered",
  "paper_not_offered",
  "frame_not_offered",
] as const;
export type SkuOfferRefusal = (typeof SKU_OFFER_REFUSALS)[number];

/**
 * Why a SKU is outside the run's Zoho-defined offer, or null when every part is in it. The holder
 * part (`COL`, `ART`, `LAX`) is never refused: it is whose edition LAX allocated, not Zoho's choice.
 */
export function skuOfferRefusal(sku: string, offer: RunOffer): SkuOfferRefusal | null {
  const parts = parsePrintSku(sku);
  if (!parts) return "not_a_sku";
  if (!samePrintGroup(parts.groupCode, offer.printGroupId)) return "other_print_group";
  if (parts.size !== offer.size) return "size_not_offered";
  if (parts.paper !== offer.paper) return "paper_not_offered";
  if (!offer.frames.includes(parts.frame)) return "frame_not_offered";
  return null;
}

export function isSkuInOffer(sku: string, offer: RunOffer): boolean {
  return skuOfferRefusal(sku, offer) === null;
}

/** Every SKU the run's offer allows: one per offered frame and holder, at most 12. */
export function offeredSkus(offer: RunOffer): string[] {
  if (!isPrintSizeCode(offer.size) || !isPrintPaperCode(offer.paper)) return [];
  const skus: string[] = [];
  for (const frame of new Set(offer.frames)) {
    for (const allocation of PRINT_ALLOCATION_CODES) {
      const sku = buildPrintSku({
        groupCode: offer.printGroupId,
        size: offer.size,
        paper: offer.paper,
        frame,
        allocation,
      });
      if (sku) skus.push(sku);
    }
  }
  return skus;
}

/**
 * The run's offer as Zoho defines it on its `Print_Products` record (`Print_Size`, `Print_Paper`,
 * `Frames_Offered`, design 1.5), or null when Zoho does not define one yet: a size or paper that is
 * blank or not a LAX code. Frames that are not LAX codes are left out (an unknown picklist value
 * is the catalogue sync's hold, never an offered frame).
 */
export function runOfferOf(
  printGroupId: string,
  record: {
    printSize: string | null;
    printPaper: string | null;
    framesOffered: readonly string[];
  },
): RunOffer | null {
  const size = record.printSize?.trim() ?? "";
  const paper = record.printPaper?.trim() ?? "";
  if (!isPrintSizeCode(size) || !isPrintPaperCode(paper)) return null;
  return {
    printGroupId,
    size,
    paper,
    frames: record.framesOffered.filter((frame): frame is PrintFrameCode =>
      isPrintFrameCode(frame),
    ),
  };
}
