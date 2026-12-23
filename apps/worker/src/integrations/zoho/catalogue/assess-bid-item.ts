import {
  type ArtworkRegisterEntry,
  type BidItemFacts,
  type BidItemType,
  type CodeRegistry,
  type ProductLaxState,
  type ProductRecord,
  type RegisterFieldValues,
  StockCodeError,
  type StockCodeSeries,
  type ZohoChange,
  bidItemArtist,
  holdBlocksApply,
  isBidItemType,
  itemTypeFromZoho,
  laxSyncIssue,
  makerSegment,
  nextStockCode,
  objectCategoryCode,
  objectSeries,
  productHolds,
  reconcileZohoChange,
} from "@auction/artwork-register-contracts";
import type { ZohoCatalogueOutcomeInput } from "@auction/persistence/interfaces";
import { zohoPriceText } from "../artwork/assess-product.js";
import type { CatalogueBidFields, CatalogueOriginal } from "./catalogue-records.js";

/** A `Products` record with its Bid item fields read (ZOHO_BID_ITEMS_MODE not off). */
export type CatalogueBidProduct = CatalogueOriginal & { bid: CatalogueBidFields };

/**
 * Whether a Products record goes through the Bid item path: its `Item_Type` is not Artwork (or not
 * one LAX knows, which is a hold there), or the register already holds it as a Bid item.
 */
export function isBidItemRecord(
  product: CatalogueOriginal,
  existing: Pick<ArtworkRegisterEntry, "kind"> | null,
): product is CatalogueBidProduct {
  if (!product.bid) return false;
  return itemTypeFromZoho(product.bid.itemType) !== "artwork" || existing?.kind === "object";
}

/** What LAX holds for a Bid item, read by the caller. */
export type BidItemContext = {
  /** The register entry for this Product (any kind), or null for a new one. */
  existing: ArtworkRegisterEntry | null;
  registry: CodeRegistry;
  /** True once a LAX Bid lot was made for the item. */
  lotCreated: boolean;
  /** The highest number already issued for the series, plus what this pass would issue. */
  highestIssued: (series: StockCodeSeries) => number | null;
  /** The registration year written into a new code. */
  now: Date;
};

/** The Bid item's Zoho facts as register fields. */
export function bidItemFields(
  product: CatalogueBidProduct,
  itemType: BidItemType,
): Partial<RegisterFieldValues> {
  const { bid } = product;
  const fields: Partial<RegisterFieldValues> = {
    dimensions: product.dimensions,
    year: product.year,
    catalogueStatus: product.status,
    zohoPrice: zohoPriceText(product.unitPrice),
    artist: bidItemArtist(itemType, bid.maker),
    itemType,
    bidDetails: {
      materials: bid.materials,
      conditionSummary: bid.conditionSummary,
      provenance: bid.provenance,
      fields: bid.fields,
    },
    restrictedMaterial: bid.restrictedMaterial,
    proposedConsignor: bid.proposedConsignor,
  };
  if (product.title) fields.title = product.title;
  return fields;
}

/** The register's Bid item facts for a new entry. */
export function newBidItemFacts(product: CatalogueBidProduct, itemType: BidItemType): BidItemFacts {
  const { bid } = product;
  return {
    itemType,
    maker: bid.maker,
    details: {
      materials: bid.materials,
      conditionSummary: bid.conditionSummary,
      provenance: bid.provenance,
      fields: bid.fields,
    },
    proposedConsignor: bid.proposedConsignor,
    restrictedMaterial: bid.restrictedMaterial,
    restrictedMaterialCleared: null,
  };
}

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

/**
 * Decides what a Bid item (`Products`, `Item_Type` Watch, Jewellery or Object) means (design 1.2,
 * 2.4, 3.1; PR 5). Pure: nothing is issued or written; the caller records or applies the result.
 *
 * - A hold that stops the record (an unknown `Item_Type` or `Maker_Code`, a typed stock code on a
 *   new item, `Item_Type` changed between Artwork and a Bid item once the code is issued, or after
 *   a lot, a changed stock code or maker segment) is a **hold**: nothing is applied.
 * - Restricted material not `None` and not cleared for its value is a hold too, but it does not
 *   stop the record: the item is registered and kept up to date, and only "Offer at auction" waits
 *   for an Administrator (flow 2.4). Its holds travel with the create or update.
 * - A new item is a **create** that issues `LAX-OBJ-{CAT}-{MAKER}-{YY}-{NNNN}` (10.3) from its
 *   category and `Maker_Code` (or `GEN`).
 * - An item already in the register is an **update** of the Zoho-owned fields that differ, or
 *   **unchanged**.
 */
export function assessBidItem(
  product: CatalogueBidProduct,
  ctx: BidItemContext,
): ZohoCatalogueOutcomeInput {
  const { bid } = product;
  const parsed = itemTypeFromZoho(bid.itemType);
  const existing = ctx.existing;
  const appliedBid = existing?.kind === "object" ? (existing.bidItem ?? null) : null;
  const record: ProductRecord = {
    itemType: bid.itemType,
    artistZohoId: product.artist?.id ?? null,
    collectionCode: product.collectionCode,
    makerCode: bid.makerCode,
    referenceStockCode: product.stockCode,
    restrictedMaterial: bid.restrictedMaterial,
  };
  const state: ProductLaxState = {
    applied: existing
      ? {
          itemType: appliedBid?.itemType ?? "artwork",
          artistZohoId: existing.artist.zohoArtistId,
          collectionCode: null,
          stockCode: existing.stockCode,
        }
      : null,
    laxIssuesStockCodes: true,
    artistCode: null,
    registry: ctx.registry,
    lotCreated: ctx.lotCreated,
    restrictedMaterialCleared: appliedBid?.restrictedMaterialCleared ?? null,
  };
  const detail: Record<string, unknown> = {
    itemType: parsed,
    makerCode: bid.makerCode,
    restrictedMaterial: bid.restrictedMaterial,
  };

  if (!product.modifiedAt) {
    return outcome(
      product,
      { outcome: "skipped", reason: "invalid_modified_time", code: null },
      detail,
    );
  }
  if (!existing && !product.title) {
    return outcome(product, { outcome: "skipped", reason: "missing_title", code: null }, detail);
  }

  const holds = productHolds(record, state);
  const held = { holds: holds.map((h) => ({ ...h })) };
  const withIssue = holds.length > 0 ? { ...detail, laxSyncIssue: laxSyncIssue(holds) } : detail;
  const blocking = holds.filter(holdBlocksApply);
  if (blocking.length > 0 || parsed === null || !isBidItemType(parsed)) {
    return outcome(
      product,
      {
        outcome: "hold",
        reason: blocking[0]?.reason ?? holds[0]?.reason ?? "item_type_locked",
        code: existing?.stockCode ?? product.stockCode,
        ...held,
      },
      withIssue,
    );
  }

  if (existing) {
    const change: ZohoChange = {
      zohoProductId: product.id,
      modifiedAt: product.modifiedAt,
      fields: bidItemFields(product, parsed),
    };
    const result = reconcileZohoChange(existing, change);
    // Stale only when the register holds a newer Zoho version. The same version read again (a
    // LAX-side re-check, such as a clearance) is unchanged, so its holds are still re-checked.
    const newer =
      existing.zohoModifiedAt !== null &&
      existing.zohoModifiedAt.getTime() > product.modifiedAt.getTime();
    if (newer) {
      return outcome(
        product,
        { outcome: "stale", reason: "older_than_register", code: existing.stockCode, ...held },
        withIssue,
      );
    }
    const changed = Object.keys(result.apply);
    return outcome(
      product,
      {
        outcome: changed.length > 0 ? "update" : "unchanged",
        reason: holds[0]?.reason ?? null,
        code: existing.stockCode,
        ...held,
      },
      changed.length > 0 ? { ...withIssue, changes: changed } : withIssue,
    );
  }

  const series = objectSeries({
    category: objectCategoryCode(parsed),
    maker: makerSegment(bid.makerCode),
  });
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
      { ...withIssue, error: error.message },
    );
  }
  return outcome(
    product,
    { outcome: "create", reason: "would_issue_stock_code", code, ...held },
    { ...withIssue, wouldIssue: { stockCode: code } },
  );
}
