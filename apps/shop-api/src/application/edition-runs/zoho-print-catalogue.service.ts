import {
  MANAGED_IN_ZOHO_MESSAGE,
  PRINT_CATALOGUE_ACTOR,
  type PrintCatalogueApplyAnswer,
  type PrintCatalogueApplyRequest,
  type PrintCatalogueFields,
  type PrintCatalogueMaster,
  type PrintCatalogueRefusal,
  managedInZohoRefusal,
} from "@auction/artwork-register-contracts";
import { SHOP_API_ERROR_CODES } from "@auction/shop-contracts";
import {
  type EditionRunSpec,
  LAX_STANDARD_ALLOCATION,
  type MainRunSpec,
  type ProofsKept,
  SHOP_EDITION_COUNT,
  ShopDomainError,
} from "@auction/shop-domain";
import { ShopApiError } from "../../errors/shop-api-error.js";
import { type EditionRunService, changeRun } from "./create-edition-run.service.js";
import type { PrintsFromOriginalService } from "./create-prints-from-original.service.js";
import { newRunCommand } from "./edition-run-input.js";
import type { EditionRunTx } from "./edition-run.ports.js";

/**
 * Who masters the print catalogue fields of LAX Shop's prints listings (`PRINT_CATALOGUE_MASTER`,
 * design zoho-catalogue-master 4.3 step 3). `lax` (default): Shop Admin edits them, as today.
 * `zoho`: they are Zoho's; Shop Admin refuses an edit with `409 managed_in_zoho`, and only the
 * Zoho apply (and its revert's copy-back) changes them.
 */
export type { PrintCatalogueMaster };

/** The refusal of a Shop Admin edit to a Zoho-owned print field while Zoho is the master. */
export class ManagedInZohoError extends ShopApiError {
  constructor(readonly fields: readonly string[]) {
    super(SHOP_API_ERROR_CODES.MANAGED_IN_ZOHO, MANAGED_IN_ZOHO_MESSAGE, 409);
  }

  override responseFields(): Record<string, unknown> {
    return { reason: "managed_in_zoho", fields: [...this.fields] };
  }
}

/**
 * Throws `managed_in_zoho` when Zoho masters the print catalogue and any of these prints-listing
 * fields would change (`LAX_RECORD_FIELDS.shop_artwork_prints`). The backstop of the freeze: the
 * Shop Admin forms keep their inputs until PR 4.
 */
export function assertPrintFieldsEditable(
  master: PrintCatalogueMaster,
  changedFields: readonly string[],
): void {
  const refusal = managedInZohoRefusal("shop_artwork_prints", changedFields, {
    zohoLinked: master === "zoho",
  });
  if (refusal) throw new ManagedInZohoError(refusal.fields);
}

/** A prints listing's Zoho-owned columns, read under the listing's row lock. */
export type ZohoPrintListing = {
  artworkId: string;
  artistId: string;
  importKey: string;
  title: string;
  printSize: string | null;
  printPaper: string | null;
  printPricePence: number | null;
  /** Null until Zoho is the master. */
  framesOffered: readonly string[] | null;
  /** The Zoho Product id of the original the listing's run is printed from. */
  originalZohoId: string | null;
  mainRunArtworkId: string | null;
};

export type ZohoPrintListingColumns = Pick<
  ZohoPrintListing,
  "title" | "printSize" | "printPaper" | "printPricePence"
> & { framesOffered: readonly string[] };

/** The prints listing columns the Zoho apply reads and writes, bound to one shop transaction. */
export interface ZohoPrintListingStore {
  /** The original's lax.art listing, by its Zoho Product id. */
  findOriginalListing(originalZohoId: string): Promise<{ artworkId: string } | null>;
  /** Locks and reads a prints listing; null when it is not one (or does not exist). */
  lockListing(artworkId: string): Promise<ZohoPrintListing | null>;
  writeColumns(artworkId: string, columns: Partial<ZohoPrintListingColumns>): Promise<void>;
}

export type ZohoPrintCatalogueTx = { runs: EditionRunTx; listings: ZohoPrintListingStore };

export interface ZohoPrintCatalogueUnitOfWork {
  run<T>(fn: (tx: ZohoPrintCatalogueTx) => Promise<T>): Promise<T>;
}

const CAPABILITY = "catalogue.write";

const refused = (code: PrintCatalogueRefusal, message: string): PrintCatalogueApplyAnswer => ({
  outcome: "refused",
  listingArtworkId: null,
  changed: [],
  refusal: { code, message },
});

/** Thrown inside the transaction to roll it back and answer with a refusal. */
class Refusal extends Error {
  constructor(readonly answer: PrintCatalogueApplyAnswer) {
    super(answer.refusal?.message ?? "refused");
  }
}

/** Thrown at the end of a dry run to roll its writes back and answer with what they were. */
class DryRun extends Error {
  constructor(readonly answer: PrintCatalogueApplyAnswer) {
    super("dry run");
  }
}

/** Zoho's edition in LAX Shop's run terms. A 24 split 10 / 10 / 4 keeps a LAX standard run. */
export function mainRunFromZoho(
  edition: PrintCatalogueFields["edition"],
  current: MainRunSpec | null,
  linkedToOriginal: boolean,
): MainRunSpec {
  if (edition.type === "open") return { type: "open", ratio: { ...edition.ratio } };
  const standard =
    edition.size === SHOP_EDITION_COUNT &&
    edition.allocation.buyer === LAX_STANDARD_ALLOCATION.buyer &&
    edition.allocation.artist === LAX_STANDARD_ALLOCATION.artist &&
    edition.allocation.lax === LAX_STANDARD_ALLOCATION.lax;
  if (standard && (current === null || current.type === "lax_standard")) {
    return { type: "lax_standard" };
  }
  return {
    type: "custom_limited",
    size: edition.size,
    allocation: { ...edition.allocation },
    linkedToOriginal,
  };
}

function withMain(current: EditionRunSpec, main: MainRunSpec): EditionRunSpec {
  return current.type === "companion" ? { ...current, run: main } : main;
}

function mainOf(spec: EditionRunSpec): MainRunSpec | null {
  if (spec.type === "companion") return spec.run;
  if (spec.type === "proof" || spec.type === "set_apart") return null;
  return spec;
}

const sortedFrames = (frames: readonly string[]) => [...frames].sort();
const sameFrames = (a: readonly string[] | null, b: readonly string[]) =>
  a !== null && JSON.stringify(sortedFrames(a)) === JSON.stringify(sortedFrames(b));
const sameProofs = (a: ProofsKept, b: ProofsKept) =>
  a.ap === b.ap && a.pp === b.pp && a.hc === b.hc && a.bat === b.bat;

/** The new-run input of a run made from Zoho, in Shop Admin's request shape. */
function newRunInput(fields: PrintCatalogueFields) {
  const spec =
    fields.edition.type === "open"
      ? { type: "open" as const, ratio: { ...fields.edition.ratio } }
      : {
          type: "custom_limited" as const,
          size: fields.edition.size,
          allocation: { ...fields.edition.allocation },
        };
  return { spec, proofsKept: { ...fields.proofsKept } };
}

/**
 * Makes a run's LAX Shop prints listing match Zoho's catalogue fields (design 2.2, PR 3b), in one
 * shop transaction. A run with no listing gets a draft made the way Shop Admin makes one (from the
 * original, or as a companion of its main run). An existing listing's run changes through the same
 * `changeRun` as "Replace run", so LAX Shop's rules decide (a numbered plan is fixed once prints
 * are offered); a refusal writes nothing and is answered, never thrown. Every change is kept in the
 * listing's history with the Zoho record and the reason. Applying the same values twice writes
 * nothing the second time.
 */
export function createZohoPrintCatalogueService(deps: {
  uow: ZohoPrintCatalogueUnitOfWork;
  runs: Pick<EditionRunService, "record">;
  printsFromOriginal: Pick<PrintsFromOriginalService, "recordIn">;
}) {
  const { uow, runs, printsFromOriginal } = deps;

  async function create(
    tx: ZohoPrintCatalogueTx,
    request: PrintCatalogueApplyRequest,
  ): Promise<PrintCatalogueApplyAnswer> {
    const { fields } = request;
    let artworkId: string;
    if (request.role === "main") {
      const original = await tx.listings.findOriginalListing(request.originalZohoId);
      if (!original) {
        throw new Refusal(
          refused(
            "original_listing_missing",
            "The original has no lax.art listing to make the prints from yet.",
          ),
        );
      }
      const made = await printsFromOriginal.recordIn(tx.runs, {
        originalArtworkId: original.artworkId,
        title: fields.title,
        run: newRunInput(fields),
        actorSubjectId: PRINT_CATALOGUE_ACTOR,
      });
      artworkId = made.artworkId;
    } else {
      const mainId = request.mainListingArtworkId;
      const main = mainId ? await tx.listings.lockListing(mainId) : null;
      const mainArtwork = mainId ? await tx.runs.prints.lockArtwork(mainId) : null;
      if (!main || !mainArtwork) {
        throw new Refusal(
          refused("main_listing_missing", "The main run has no listing in LAX Shop yet."),
        );
      }
      const listing = await tx.runs.listings.copyFromMainRun({
        mainArtworkId: main.artworkId,
        slug: `${mainArtwork.slug}-${fields.printSize}-${fields.printPaper}`.toLowerCase(),
        onSlugTaken: "next_free",
        title: fields.title,
        printPricePence: fields.printPricePence,
      });
      const input = newRunInput(fields);
      await runs.record(tx.runs, {
        artwork: { artworkId: listing.artworkId, artistId: main.artistId },
        spec: {
          type: "companion",
          mainRunId: main.artworkId,
          run: mainRunFromZoho(fields.edition, null, mainArtwork.sourceOriginalArtworkId !== null),
        },
        command: newRunCommand({ spec: input.spec, proofsKept: input.proofsKept }),
        actorSubjectId: PRINT_CATALOGUE_ACTOR,
      });
      artworkId = listing.artworkId;
    }
    await tx.listings.writeColumns(artworkId, {
      printSize: fields.printSize,
      printPaper: fields.printPaper,
      printPricePence: fields.printPricePence,
      framesOffered: fields.framesOffered,
    });
    await tx.runs.audit.append({
      actorSubjectId: PRINT_CATALOGUE_ACTOR,
      capability: CAPABILITY,
      action: "create_listing_from_zoho",
      targetType: "shop_artwork",
      targetId: artworkId,
      afterJson: { reason: request.reason, zohoRecordId: request.zohoRecordId, fields },
    });
    await tx.runs.prints.touch(artworkId);
    return { outcome: "created", listingArtworkId: artworkId, changed: [], refusal: null };
  }

  async function update(
    tx: ZohoPrintCatalogueTx,
    request: PrintCatalogueApplyRequest,
    listingArtworkId: string,
  ): Promise<PrintCatalogueApplyAnswer> {
    const { fields } = request;
    const listing = await tx.listings.lockListing(listingArtworkId);
    const artwork = await tx.runs.prints.lockArtwork(listingArtworkId);
    const current = await tx.runs.runs.getRun(listingArtworkId);
    const main = current ? mainOf(current.spec) : null;
    if (!listing || !artwork || !current || !main) {
      return refused("listing_mismatch", "That listing is not a run of prints.");
    }
    if (listing.originalZohoId !== request.originalZohoId) {
      return refused("listing_mismatch", "That listing is printed from another original.");
    }
    const changed: string[] = [];
    const columns: Partial<ZohoPrintListingColumns> = {};
    if (listing.title !== fields.title) {
      columns.title = fields.title;
      changed.push("title");
    }
    if (listing.printSize !== fields.printSize) {
      columns.printSize = fields.printSize;
      changed.push("printSize");
    }
    if (listing.printPaper !== fields.printPaper) {
      columns.printPaper = fields.printPaper;
      changed.push("printPaper");
    }
    if (listing.printPricePence !== fields.printPricePence) {
      columns.printPricePence = fields.printPricePence;
      changed.push("printPricePence");
    }
    if (!sameFrames(listing.framesOffered, fields.framesOffered)) {
      columns.framesOffered = fields.framesOffered;
      changed.push("allowedFrames");
    }
    const nextMain = mainRunFromZoho(
      fields.edition,
      main,
      artwork.sourceOriginalArtworkId !== null,
    );
    const next = withMain(current.spec, nextMain);
    const runChanged = JSON.stringify(next) !== JSON.stringify(current.spec);
    const proofsKept = request.role === "main" ? fields.proofsKept : current.proofsKept;
    const proofsChanged = !sameProofs(proofsKept, current.proofsKept);
    if (runChanged || proofsChanged) {
      try {
        await changeRun(tx.runs, artwork, current, next, proofsKept);
      } catch (error) {
        if (!(error instanceof ShopDomainError)) throw error;
        const fixed = /offered for sale/.test(error.message);
        throw new Refusal(
          refused(fixed ? "run_fixed_after_offer" : "run_invalid", `${error.message}.`),
        );
      }
      if (runChanged) changed.push("run");
      if (proofsChanged) changed.push("proofsKept");
    }
    if (changed.length === 0) {
      return { outcome: "unchanged", listingArtworkId, changed, refusal: null };
    }
    if (Object.keys(columns).length > 0) await tx.listings.writeColumns(listingArtworkId, columns);
    await tx.runs.audit.append({
      actorSubjectId: PRINT_CATALOGUE_ACTOR,
      capability: CAPABILITY,
      action: "apply_zoho_print_catalogue",
      targetType: "shop_artwork",
      targetId: listingArtworkId,
      beforeJson: {
        title: listing.title,
        printSize: listing.printSize,
        printPaper: listing.printPaper,
        printPricePence: listing.printPricePence,
        framesOffered: listing.framesOffered,
        run: current.spec,
        proofsKept: current.proofsKept,
      },
      afterJson: {
        reason: request.reason,
        zohoRecordId: request.zohoRecordId,
        changed,
        ...columns,
        run: next,
        proofsKept,
      },
    });
    await tx.runs.prints.touch(listingArtworkId);
    return { outcome: "applied", listingArtworkId, changed, refusal: null };
  }

  return {
    async apply(request: PrintCatalogueApplyRequest): Promise<PrintCatalogueApplyAnswer> {
      try {
        return await uow.run(async (tx) => {
          const answer = request.listingArtworkId
            ? await update(tx, request, request.listingArtworkId)
            : request.createIfMissing
              ? await create(tx, request)
              : refused("listing_missing", "LAX Shop has no listing for this run.");
          // A dry run answers what would change and rolls every write back.
          if (request.dryRun) throw new DryRun(answer);
          return answer;
        });
      } catch (error) {
        if (error instanceof DryRun) return error.answer;
        if (error instanceof Refusal) return error.answer;
        if (error instanceof ShopDomainError) {
          return refused("run_invalid", `${error.message}.`);
        }
        throw error;
      }
    },
  };
}

export type ZohoPrintCatalogueService = ReturnType<typeof createZohoPrintCatalogueService>;
