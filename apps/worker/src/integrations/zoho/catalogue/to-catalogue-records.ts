import {
  BID_CATEGORY_FIELDS,
  type BidCategoryValue,
  isBidItemType,
  itemTypeFromZoho,
  ownCategoryFields,
} from "@auction/artwork-register-contracts";
import type { CatalogueArtist } from "../artwork/catalogue-product.js";
import { toCatalogueProduct } from "../artwork/to-catalogue-product.js";
import type {
  CatalogueBidFields,
  CatalogueOriginal,
  CataloguePrintRun,
  CatalogueSiblingRun,
} from "./catalogue-records.js";

function text(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/** A lookup arrives as `{ id, name }` or as the bare id, depending on the query. */
function lookupId(value: unknown): string | null {
  if (typeof value === "object" && value !== null) return text((value as { id?: unknown }).id);
  if (typeof value === "number") return String(value);
  return text(value);
}

/** A picklist value; Zoho sends `-None-` for an unset single-select picklist. */
function pick(value: unknown): string | null {
  const v = text(value);
  return v === null || v === "-None-" ? null : v;
}

/** A number as Zoho sends it (a number, or text for some field types); blank is null. */
function num(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

/** A multi-select picklist: an array of values, or one `;`-separated text. */
function many(value: unknown): string[] {
  const parts = Array.isArray(value) ? value : typeof value === "string" ? value.split(";") : [];
  return parts.map((part) => pick(part)).filter((part): part is string => part !== null);
}

function date(value: unknown): Date | null {
  const raw = text(value);
  if (!raw) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Pounds (Zoho currency) to pence, or null. */
function pence(value: unknown): number | null {
  const pounds = num(value);
  return pounds === null ? null : Math.round(pounds * 100);
}

/** Reads one `Print_Products` row, or null when it has no id. */
export function toCataloguePrintRun(row: Record<string, unknown>): CataloguePrintRun | null {
  const id = lookupId(row.id);
  if (!id) return null;
  return {
    id,
    modifiedAt: date(row.Modified_Time),
    name: text(row.Name),
    linkedOriginalArtwork: lookupId(row.Linked_Original_Artwork),
    runRole: pick(row.Run_Role),
    mainPrintRun: lookupId(row.Main_Print_Run),
    editionType: pick(row.Edition_Type),
    totalEditionQuantity: num(row.Total_Edition_Quantity),
    collectorAllocation: num(row.Collector_Allocation),
    artistAllocation: num(row.Artist_Allocation),
    laxAllocation: num(row.LAX_Allocation),
    openRatioCollector: num(row.Open_Ratio_Collector),
    openRatioArtist: num(row.Open_Ratio_Artist),
    openRatioLax: num(row.Open_Ratio_LAX),
    printSize: pick(row.Print_Size),
    printPaper: pick(row.Print_Paper),
    framesOffered: many(row.Frames_Offered),
    basePricePence: pence(row.Base_Price),
    printGroupId: text(row.Print_Group_ID),
    runRef: text(row.LAX_Run_Ref),
  };
}

export function toCatalogueSiblingRun(row: Record<string, unknown>): CatalogueSiblingRun | null {
  const id = lookupId(row.id);
  if (!id) return null;
  return {
    id,
    runRole: pick(row.Run_Role),
    printSize: pick(row.Print_Size),
    printPaper: pick(row.Print_Paper),
  };
}

/** A multi-line text as Zoho sends it, keeping its lines; blank is null. */
function multiline(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const lines = value.replace(/\r\n?/g, "\n").trim();
  return lines === "" ? null : lines;
}

/** A lookup with its display name (`{ id, name }`), or null. */
function lookup(value: unknown): { id: string; name: string | null } | null {
  const id = lookupId(value);
  if (!id) return null;
  const name =
    typeof value === "object" && value !== null ? text((value as { name?: unknown }).name) : null;
  return { id, name };
}

/** The Bid item fields of a `Products` row (PR 5): the common ones and every category field. */
export function toCatalogueBidFields(row: Record<string, unknown>): CatalogueBidFields {
  const fields: Record<string, BidCategoryValue> = {};
  for (const field of Object.values(BID_CATEGORY_FIELDS).flat()) {
    if (!(field.api in row)) continue;
    const raw = row[field.api];
    const value =
      field.type === "number"
        ? num(raw)
        : field.type === "picklist"
          ? pick(raw)
          : field.type === "multiline"
            ? multiline(raw)
            : text(raw);
    if (value !== null) fields[field.api] = value;
  }
  const proposed = lookup(row.Proposed_Consignor);
  const itemType = pick(row.Item_Type);
  const parsed = itemTypeFromZoho(itemType);
  return {
    itemType,
    maker: text(row.Maker),
    makerCode: pick(row.Maker_Code),
    materials: text(row.Materials),
    conditionSummary: multiline(row.Condition_Summary),
    provenance: multiline(row.Provenance),
    restrictedMaterial: pick(row.Restricted_Material),
    proposedConsignor: proposed ? { zohoContactId: proposed.id, name: proposed.name } : null,
    // Only the item's own category's fields (review nit 14): values left from another category
    // on the shared layout are not its facts.
    fields: ownCategoryFields(parsed !== null && isBidItemType(parsed) ? parsed : null, fields),
  };
}

/**
 * Reads one `Products` row with its `Collection_Code`, the artist looked up as the artwork sync
 * does, and the Bid item fields when they were asked for.
 */
export function toCatalogueOriginal(
  row: Record<string, unknown>,
  artists: ReadonlyMap<string, CatalogueArtist>,
  options: { bidItems?: boolean } = {},
): CatalogueOriginal | null {
  const product = toCatalogueProduct(row, artists);
  if (!product) return null;
  const original: CatalogueOriginal = { ...product, collectionCode: pick(row.Collection_Code) };
  return options.bidItems ? { ...original, bid: toCatalogueBidFields(row) } : original;
}

/** The readers of Zoho's field shapes, for the other catalogue readers (the migration). */
export const zohoValue = { text, lookupId, pick, num, many, date, pence } as const;
