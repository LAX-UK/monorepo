import {
  type ArtworkRegisterEntry,
  type CatalogueHold,
  type CodeRegistry,
  type FieldConflict,
  type ProductLaxState,
  type ProductRecord,
  StockCodeError,
  type StockCodeSeries,
  laxSyncIssue,
  nextStockCode,
  productHolds,
} from "@auction/artwork-register-contracts";
import type { ZohoCatalogueOutcomeInput } from "@auction/persistence/interfaces";
import { assessProduct } from "../artwork/assess-product.js";
import { decideArtworkOutcome } from "../artwork/decide-outcome.js";
import type { CatalogueOriginal } from "./catalogue-records.js";

/** What LAX holds for an original, read by the caller. */
export type OriginalContext = {
  /** The register entry for this Product, or null for a new one. */
  existing: ArtworkRegisterEntry | null;
  /** The record already holding the stock code Zoho shows, if any (existing Products only). */
  holderOfStockCode: ArtworkRegisterEntry | null;
  registry: CodeRegistry;
  /**
   * The highest number already issued for the series, plus the codes this pass would already
   * issue in it, so two new originals in one pass are reported with two different numbers.
   */
  highestIssued: (series: StockCodeSeries) => number | null;
  /** The registration year written into a new code. */
  now: Date;
};

/** The artist code LAX knows for the Product's artist, from the artist registry. */
export function registryArtistCode(
  registry: CodeRegistry,
  artistZohoId: string | null,
): string | null {
  if (!artistZohoId) return null;
  return registry.artists.find((a) => a.zohoArtistId === artistZohoId)?.code ?? null;
}

/** Skips that stop a new original whatever its stock code (the code itself LAX now issues). */
const NEW_ORIGINAL_SKIPS = [
  "demo_artist",
  "invalid_modified_time",
  "missing_title",
  "missing_artist",
];

function outcome(
  product: CatalogueOriginal,
  fields: Pick<ZohoCatalogueOutcomeInput, "outcome" | "reason" | "code"> &
    Partial<Pick<ZohoCatalogueOutcomeInput, "holds">>,
  detail: Record<string, unknown>,
): ZohoCatalogueOutcomeInput {
  return {
    module: "Products",
    zohoRecordId: product.id,
    title: product.title,
    zohoModifiedAt: product.modifiedAt,
    holds: [],
    detail,
    ...fields,
  };
}

/** The Zoho field a LAX-owned register field is read from, for the hold and `LAX_Sync_Issue`. */
const ZOHO_FIELD_OF: Partial<Record<FieldConflict["field"], string>> = {
  stockCode: "Reference_Stock_Code",
};

/** A LAX-owned field Zoho changed that `productHolds` did not already hold: held, never applied. */
function conflictHold(conflict: FieldConflict): CatalogueHold {
  const field = ZOHO_FIELD_OF[conflict.field] ?? conflict.field;
  const kept =
    conflict.laxValue === null || conflict.laxValue === undefined || conflict.laxValue === ""
      ? "blank"
      : String(conflict.laxValue);
  return {
    field,
    reason: "identity_code_conflict",
    zohoValue: conflict.zohoValue ?? null,
    laxValue: conflict.laxValue ?? null,
    waitsFor: "zoho_edit",
    message: `${field} is kept by LAX and cannot change in Zoho. LAX keeps ${kept}. Change it back.`,
  };
}

/**
 * Decides what an original (`Products`, `Item_Type` Artwork) means under the owners' ID
 * conventions, once LAX issues stock codes (design 10.4, PR 2 reports it in dry run only):
 *
 * - A new Product with a **blank** `Reference_Stock_Code` is a **create** that reports the code
 *   LAX **would issue** from the artist's registry code and `Collection_Code`, instead of today's
 *   `missing_stock_code` skip.
 * - A new Product with a **typed** code is a **hold** (`stock_code_typed`): LAX issues codes.
 * - No or an unregistered `Collection_Code` is a hold; so is a change of `Artist` or
 *   `Collection_Code` once the code is issued.
 * - An original already in the register is compared as the artwork sync does (update, unchanged,
 *   stale), after the holds.
 *
 * Pure: nothing is issued or written; the caller records the result.
 */
export function assessOriginal(
  product: CatalogueOriginal,
  ctx: OriginalContext,
): ZohoCatalogueOutcomeInput {
  const assessment = assessProduct(product);
  const artistCode = registryArtistCode(ctx.registry, product.artist?.id ?? null);
  const record: ProductRecord = {
    itemType: "Artwork",
    artistZohoId: product.artist?.id ?? null,
    collectionCode: product.collectionCode,
    makerCode: null,
    referenceStockCode: product.stockCode,
    restrictedMaterial: null,
  };
  const state: ProductLaxState = {
    applied: ctx.existing
      ? {
          itemType: "artwork",
          artistZohoId: ctx.existing.artist.zohoArtistId ?? null,
          collectionCode: null,
          stockCode: ctx.existing.stockCode,
        }
      : null,
    laxIssuesStockCodes: true,
    artistCode,
    registry: ctx.registry,
    lotCreated: false,
    restrictedMaterialCleared: null,
  };
  const detail: Record<string, unknown> = { collectionCode: product.collectionCode, artistCode };
  if (assessment.gaps.length > 0) detail.gaps = assessment.gaps;

  if (assessment.blockers.includes("demo_artist")) {
    return outcome(product, { outcome: "skipped", reason: "demo_artist", code: null }, detail);
  }
  if (!ctx.existing) {
    const skip = assessment.blockers.find((b) => NEW_ORIGINAL_SKIPS.includes(b));
    if (skip) return outcome(product, { outcome: "skipped", reason: skip, code: null }, detail);
  }

  const holds = productHolds(record, state);
  if (holds.length > 0) {
    return outcome(
      product,
      {
        outcome: "hold",
        reason: holds[0]?.reason ?? null,
        code: ctx.existing?.stockCode ?? product.stockCode,
        holds: holds.map((h) => ({ ...h })),
      },
      { ...detail, laxSyncIssue: laxSyncIssue(holds) },
    );
  }

  if (ctx.existing) {
    const decision = decideArtworkOutcome(assessment, {
      existing: ctx.existing,
      holderOfStockCode: ctx.holderOfStockCode,
    });
    if (Object.keys(decision.changes).length > 0) detail.changes = decision.changes;
    if (decision.outcome === "conflict") {
      // A LAX-owned (identity) field that differs in Zoho is never applied (design 3.1, "Keep
      // LAX's"). `productHolds` holds a changed stock code above; this keeps any other one held too.
      detail.conflicts = decision.conflicts;
      const holds = decision.conflicts.map(conflictHold);
      return outcome(
        product,
        {
          outcome: "hold",
          reason: "identity_code_conflict",
          code: ctx.existing.stockCode,
          holds: holds.map((h) => ({ ...h })),
        },
        { ...detail, laxSyncIssue: laxSyncIssue(holds) },
      );
    }
    const kind = decision.outcome === "create" ? "unchanged" : decision.outcome;
    return outcome(
      product,
      { outcome: kind, reason: decision.reason, code: ctx.existing.stockCode },
      detail,
    );
  }

  // New, with a blank code (a typed one is held above), a registered artist and collection.
  if (!artistCode || !product.collectionCode) {
    return outcome(
      product,
      { outcome: "skipped", reason: "code_parts_missing", code: null },
      detail,
    );
  }
  const series: StockCodeSeries = {
    kind: "original",
    artist: artistCode,
    second: product.collectionCode,
  };
  let code: string;
  try {
    code = nextStockCode(
      { ...series, year: ctx.now.getUTCFullYear() % 100 },
      ctx.highestIssued(series),
    );
  } catch (error) {
    if (!(error instanceof StockCodeError)) throw error;
    return outcome(
      product,
      { outcome: "skipped", reason: "stock_code_not_issuable", code: null },
      { ...detail, error: error.message },
    );
  }
  return outcome(
    product,
    { outcome: "create", reason: "would_issue_stock_code", code },
    { ...detail, wouldIssue: { stockCode: code } },
  );
}
