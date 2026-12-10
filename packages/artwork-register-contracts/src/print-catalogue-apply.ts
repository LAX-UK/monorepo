import { z } from "zod";
import type { PrintRunRecord } from "./catalogue-holds.js";
import type { MoveRefusalCode } from "./move-originals.js";
import { editionTypeFromZoho } from "./print-run-plan.js";
import { type RunRole, runRoleFromZoho } from "./print-run.js";
import {
  PRINT_FRAME_CODES,
  PRINT_PAPER_CODES,
  PRINT_SIZE_CODES,
  type PrintFrameCode,
} from "./print-sku.js";

/**
 * Zoho is the print catalogue master (design zoho-catalogue-master, PR 3b). The worker reads a
 * `Print_Products` run, decides it can be applied (no hold, 3.1), and asks lax shop to make its
 * prints listing match over the inventory machine route. lax shop owns the change: it reuses its
 * own run rules (a run nothing has been offered from is planned again; an open run's new ratio
 * starts a new period), records it in the listing's history, and refuses what its rules refuse.
 * The worker turns a refusal into a hold (`lax_shop_refused`), never an overwrite.
 *
 * The same route copies Zoho's values back into LAX when the flip is reverted (4.3, "after step
 * 9"), with the reason `reverted_from_zoho_master` in the listing's history.
 */
export const PRINT_CATALOGUE_APPLY_SUBROUTE = "/zoho-print-catalogue";

/** Why a listing changed, kept in its history (`shop_admin_audit`). */
export const PRINT_CATALOGUE_APPLY_REASONS = ["zoho_master", "reverted_from_zoho_master"] as const;
export type PrintCatalogueApplyReason = (typeof PRINT_CATALOGUE_APPLY_REASONS)[number];

/** The actor lax shop records for a change made from Zoho. */
export const PRINT_CATALOGUE_ACTOR = "system:zoho-catalogue-master";

const count = z.number().int().min(0).max(100_000);

export const printCatalogueEditionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("numbered"),
    size: count,
    allocation: z.object({ buyer: count, artist: count, lax: count }),
  }),
  z.object({
    type: z.literal("open"),
    ratio: z.object({ buyer: count, artist: count, lax: count }),
  }),
]);
export type PrintCatalogueEdition = z.infer<typeof printCatalogueEditionSchema>;

/** The Zoho-owned fields of a run, in lax shop's terms (design 1.7, `shop_artwork` prints). */
export const printCatalogueFieldsSchema = z.object({
  title: z.string().trim().min(1).max(500),
  edition: printCatalogueEditionSchema,
  printSize: z.enum(PRINT_SIZE_CODES),
  printPaper: z.enum(PRINT_PAPER_CODES),
  framesOffered: z.array(z.enum(PRINT_FRAME_CODES)).max(PRINT_FRAME_CODES.length),
  printPricePence: z.number().int().min(0).nullable(),
  /** Main runs only; a companion keeps none. */
  proofsKept: z.object({ ap: count, pp: count, hc: count, bat: count }),
});
export type PrintCatalogueFields = z.infer<typeof printCatalogueFieldsSchema>;

export const printCatalogueApplyRequestSchema = z.object({
  /** The `Print_Products` record, kept in the listing's history so it can be traced back. */
  zohoRecordId: z.string().min(1).max(32),
  role: z.enum(["main", "companion"]),
  /**
   * The run's listing when LAX has one (found by the worker's reader); null to create it. A main
   * run is created from the original's lax art listing, a companion from its main run's listing.
   */
  listingArtworkId: z.string().uuid().nullable(),
  /** The lax art listing of the original (`shop_artwork.zoho_product_id` = the Product id). */
  originalZohoId: z.string().min(1).max(32),
  /** A companion's main-run listing; null for a main run. */
  mainListingArtworkId: z.string().uuid().nullable(),
  fields: printCatalogueFieldsSchema,
  reason: z.enum(PRINT_CATALOGUE_APPLY_REASONS),
  /** False on the revert's copy-back: it changes existing listings and never makes one. */
  createIfMissing: z.boolean(),
  /**
   * True to answer what would change and write nothing: lax shop runs the change in its
   * transaction and rolls it back (the copy-back's dry run).
   */
  dryRun: z.boolean().optional(),
});
export type PrintCatalogueApplyRequest = z.infer<typeof printCatalogueApplyRequestSchema>;

export const PRINT_CATALOGUE_APPLY_OUTCOMES = [
  /** A draft listing was made for the run, with its prints. */
  "created",
  /** The listing now matches; `changed` names what moved. */
  "applied",
  /** The listing already matched: nothing was written. */
  "unchanged",
  /** lax shop's rules refused the change; nothing was written. */
  "refused",
] as const;
export type PrintCatalogueApplyOutcome = (typeof PRINT_CATALOGUE_APPLY_OUTCOMES)[number];

export const PRINT_CATALOGUE_REFUSALS = [
  /** Prints have been offered, so the numbered plan or the edition type is fixed in lax shop. */
  "run_fixed_after_offer",
  /** The original has no lax art listing to make the prints listing from. */
  "original_listing_missing",
  /** A companion's main run has no listing in lax shop yet. */
  "main_listing_missing",
  /** The listing named is not this run's (another original, or not a prints listing). */
  "listing_mismatch",
  /** lax shop's run rules refused the values (for example an allocation that does not add up). */
  "run_invalid",
  /** Copy-back only: there is no listing to copy into. */
  "listing_missing",
] as const;
export type PrintCatalogueRefusal = (typeof PRINT_CATALOGUE_REFUSALS)[number];

export const printCatalogueApplyAnswerSchema = z.object({
  outcome: z.enum(PRINT_CATALOGUE_APPLY_OUTCOMES),
  listingArtworkId: z.string().uuid().nullable(),
  changed: z.array(z.string()),
  refusal: z.object({ code: z.enum(PRINT_CATALOGUE_REFUSALS), message: z.string() }).nullable(),
});
export type PrintCatalogueApplyAnswer = z.infer<typeof printCatalogueApplyAnswerSchema>;

/**
 * Which side masters the print catalogue on the running shop-api (`PRINT_CATALOGUE_MASTER`), read
 * by the cut-over preflight (`zoho:catalogue-cutover-preflight`) over the same machine route, so the
 * flag order is checked against the running system, never the operator's shell.
 */
export const PRINT_CATALOGUE_MASTER_SUBROUTE = "/zoho-print-catalogue/master";

export const PRINT_CATALOGUE_MASTERS = ["lax", "zoho"] as const;
export type PrintCatalogueMaster = (typeof PRINT_CATALOGUE_MASTERS)[number];

/**
 * lax shop's refusal of a live apply while it still masters the print catalogue
 * (`PRINT_CATALOGUE_MASTER=lax`). shop-api sends it and the worker recognises it (flags out of
 * order), so both sides use this one constant.
 */
export const PRINT_CATALOGUE_MASTER_IS_LAX =
  "print_catalogue_master_is_lax" satisfies MoveRefusalCode;

export const printCatalogueMasterAnswerSchema = z.object({
  printCatalogueMaster: z.enum(PRINT_CATALOGUE_MASTERS),
});
export type PrintCatalogueMasterAnswer = z.infer<typeof printCatalogueMasterAnswerSchema>;

/** A `Print_Products` run with the name and identity the apply needs. */
export type PrintCatalogueSource = PrintRunRecord & {
  name: string | null;
  proofs?: { ap: number | null; pp: number | null; hc: number | null; bat: number | null };
};

/**
 * The run's Zoho-owned fields in lax shop's terms, or null when they cannot be read (a hold
 * covers every such case first: unknown codes, a plan that does not add up, no role).
 */
export function printCatalogueFieldsOf(
  run: PrintCatalogueSource,
  fallbackTitle: string,
): { role: RunRole; fields: PrintCatalogueFields } | null {
  const role = runRoleFromZoho(run.runRole);
  const type = editionTypeFromZoho(run.editionType);
  if (!role || !type) return null;
  let edition: PrintCatalogueEdition;
  if (type === "numbered") {
    const {
      totalEditionQuantity: size,
      collectorAllocation,
      artistAllocation,
      laxAllocation,
    } = run;
    if (size === null || collectorAllocation === null || artistAllocation === null) return null;
    if (laxAllocation === null) return null;
    edition = {
      type,
      size,
      allocation: { buyer: collectorAllocation, artist: artistAllocation, lax: laxAllocation },
    };
  } else {
    const { openRatioCollector: buyer, openRatioArtist: artist, openRatioLax: lax } = run;
    if (buyer === null || artist === null || lax === null) return null;
    edition = { type, ratio: { buyer, artist, lax } };
  }
  const frames = PRINT_FRAME_CODES.filter((code) => run.framesOffered.includes(code));
  const proofs = run.proofs;
  const parsed = printCatalogueFieldsSchema.safeParse({
    title: run.name?.trim() || fallbackTitle,
    edition,
    printSize: run.printSize,
    printPaper: run.printPaper,
    framesOffered: frames satisfies PrintFrameCode[],
    printPricePence: run.basePricePence,
    proofsKept:
      role === "main"
        ? {
            ap: proofs?.ap ?? 0,
            pp: proofs?.pp ?? 0,
            hc: proofs?.hc ?? 0,
            bat: proofs?.bat ?? 0,
          }
        : { ap: 0, pp: 0, hc: 0, bat: 0 },
  });
  return parsed.success ? { role, fields: parsed.data } : null;
}
