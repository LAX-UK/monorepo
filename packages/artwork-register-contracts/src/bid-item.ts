import { LONDON_TIME_ZONE, formatDayMonthOnly } from "@auction/datetime";
import type { BidCategoryValue, BidItemDetails, BidItemFacts } from "./bid-item-facts.js";
import type { ArtworkRegisterEntry } from "./entry.js";
import { type BidItemType, objectCategoryCode } from "./item-type.js";
import { type LockMessage, lockMessage } from "./lock-messages.js";

/**
 * Bid items: watches, jewellery and objects that come in from Zoho `Products` (design
 * zoho-catalogue-master 1.2, 2.4, section 5; PR 5). Zoho owns what the item is (its type, maker,
 * materials, category fields, condition summary, provenance and restricted material); LAX owns
 * the stock code (`LAX-OBJ-…`), where it is offered, the consignor and the lot's estimate.
 *
 * Everything here is pure: the worker reads Zoho and writes the register, LAX Admin and LAX Bid
 * read these rules.
 */

/** The Zoho fields every Bid item has, besides the shared catalogue fields of an original. */
export const BID_ITEM_COMMON_ZOHO_FIELDS = [
  "Item_Type",
  "Maker",
  "Maker_Code",
  "Materials",
  "Condition_Summary",
  "Provenance",
  "Restricted_Material",
  "Proposed_Consignor",
] as const;

export type BidCategoryFieldType = "text" | "multiline" | "picklist" | "number";

/** One category field of section 5. */
export type BidCategoryField = {
  /** Zoho API name. */
  api: string;
  /** How the lot prefill and LAX Admin name it. */
  label: string;
  type: BidCategoryFieldType;
  /** Written after a number in the lot prefill ("40 mm"). */
  unit?: string;
  /** Copied into the draft lot by "Offer at auction" (section 5, "In the lot prefill"). */
  prefill: boolean;
  /**
   * Never published: kept in LAX for staff with the Zoho permission to see it, never copied into
   * a lot (`Serial_Number`).
   */
  internal?: boolean;
};

/** The category fields per item type (section 5), in the order the lot prefill lists them. */
export const BID_CATEGORY_FIELDS: Readonly<Record<BidItemType, readonly BidCategoryField[]>> = {
  watch: [
    { api: "Watch_Model", label: "Model", type: "text", prefill: true },
    { api: "Watch_Reference", label: "Reference", type: "text", prefill: true },
    { api: "Serial_Number", label: "Serial number", type: "text", prefill: false, internal: true },
    { api: "Movement", label: "Movement", type: "picklist", prefill: true },
    { api: "Case_Material", label: "Case", type: "text", prefill: true },
    { api: "Case_Diameter_mm", label: "Case diameter", type: "number", unit: "mm", prefill: true },
    { api: "Bracelet_Strap", label: "Bracelet or strap", type: "text", prefill: false },
    { api: "Box_And_Papers", label: "Box and papers", type: "picklist", prefill: true },
    { api: "Service_History", label: "Service history", type: "multiline", prefill: false },
  ],
  jewellery: [
    { api: "Jewellery_Type", label: "Type", type: "picklist", prefill: true },
    { api: "Metal", label: "Metal", type: "picklist", prefill: true },
    { api: "Hallmark", label: "Hallmark", type: "text", prefill: true },
    { api: "Gemstones", label: "Gemstones", type: "multiline", prefill: true },
    {
      api: "Total_Carat_Weight",
      label: "Total carat weight",
      type: "number",
      unit: "ct",
      prefill: true,
    },
    { api: "Gem_Certificate", label: "Certificate", type: "text", prefill: true },
    { api: "Ring_Size", label: "Size", type: "text", prefill: true },
    { api: "Weight_g", label: "Weight", type: "number", unit: "g", prefill: true },
  ],
  object: [
    { api: "Object_Type", label: "Type", type: "picklist", prefill: true },
    { api: "Period", label: "Period", type: "text", prefill: true },
    { api: "Origin", label: "Origin", type: "text", prefill: true },
    { api: "Marks", label: "Marks", type: "text", prefill: true },
    { api: "Weight_kg", label: "Weight", type: "number", unit: "kg", prefill: false },
  ],
};

/**
 * The category fields LAX keeps for an item: only its own category's (section 5). An item whose
 * `Item_Type` is not one LAX knows keeps none. Values left on the Zoho layout from another
 * category (a jewel once entered as a watch) are not the item's facts.
 */
export function ownCategoryFields(
  itemType: BidItemType | null,
  fields: Readonly<Record<string, BidCategoryValue>>,
): Record<string, BidCategoryValue> {
  if (!itemType) return {};
  const own = new Set(BID_CATEGORY_FIELDS[itemType].map((field) => field.api));
  return Object.fromEntries(Object.entries(fields).filter(([api]) => own.has(api)));
}

const INTERNAL_BID_FIELDS: ReadonlySet<string> = new Set(
  Object.values(BID_CATEGORY_FIELDS)
    .flat()
    .filter((field) => field.internal)
    .map((field) => field.api),
);

/**
 * A Bid item's details as a domain event carries them (`catalogue_changed`): the internal fields
 * (`Serial_Number`) left out and the free-text provenance, which can name earlier owners, withheld.
 * The register keeps the full facts; the event only says what kind of change it was.
 */
export function bidDetailsForEvent(details: BidItemDetails | null | undefined): {
  materials: string | null;
  conditionSummary: string | null;
  provenance: "withheld" | null;
  fields: Record<string, BidCategoryValue>;
} | null {
  if (!details) return null;
  return {
    materials: details.materials,
    conditionSummary: details.conditionSummary,
    provenance: details.provenance === null ? null : "withheld",
    fields: Object.fromEntries(
      Object.entries(details.fields).filter(([api]) => !INTERNAL_BID_FIELDS.has(api)),
    ),
  };
}

/** Every Zoho field the inbound sync reads for Bid items, for the COQL select. */
export const BID_ITEM_ZOHO_FIELDS: readonly string[] = [
  ...BID_ITEM_COMMON_ZOHO_FIELDS,
  ...Object.values(BID_CATEGORY_FIELDS).flatMap((fields) => fields.map((field) => field.api)),
];

/** The register's artist name for a Bid item with no `Maker`. */
export const UNKNOWN_MAKER = "Maker unknown";

/**
 * The register's artist for a Bid item: the maker by name, and the category as its code, as in
 * the stock code (`LAX-OBJ-WAT-…`: `WAT` takes the artist slot). A Bid item has no Zoho artist.
 */
export function bidItemArtist(itemType: BidItemType, maker: string | null) {
  return {
    zohoArtistId: null,
    name: maker?.trim() || UNKNOWN_MAKER,
    code: objectCategoryCode(itemType),
  };
}

/* ------------------------------------------------------------------------------------------ */
/* Restricted material                                                                         */
/* ------------------------------------------------------------------------------------------ */

/**
 * True while restricted material stops "Offer at auction": Zoho's value is blank, unknown, or
 * anything but `None`, and no Administrator has cleared that exact value (question 9.7).
 */
export function restrictedMaterialBlocks(
  item: Pick<BidItemFacts, "restrictedMaterial" | "restrictedMaterialCleared">,
): boolean {
  const value = item.restrictedMaterial?.trim() || null;
  if (value === "None") return false;
  return value === null || item.restrictedMaterialCleared !== value;
}

/** Why a clearance cannot be recorded now, or null when it can. */
export function restrictedMaterialClearanceRefusal(
  item: Pick<BidItemFacts, "restrictedMaterial" | "restrictedMaterialCleared"> | null,
  expected: string,
): "not_a_bid_item" | "nothing_to_clear" | "value_changed" | "already_cleared" | null {
  if (!item) return "not_a_bid_item";
  const value = item.restrictedMaterial?.trim() || null;
  if (value === null || value === "None") return "nothing_to_clear";
  if (value !== expected) return "value_changed";
  if (item.restrictedMaterialCleared === value) return "already_cleared";
  return null;
}

/* ------------------------------------------------------------------------------------------ */
/* "Offer at auction" prefill                                                                  */
/* ------------------------------------------------------------------------------------------ */

/**
 * LAX Bid category slugs per item type and sub-type, held in LAX so Zoho picklist labels can be
 * reworded without breaking lot categories (section 5). A slug LAX Bid does not have leaves the lot
 * without a category for the specialist to choose.
 */
export const BID_LOT_CATEGORY_MAP = {
  watch: { default: "watches-clocks" },
  jewellery: { default: "jewellery" },
  object: {
    default: "design-decorative-arts",
    byObjectType: {
      Furniture: "design-decorative-arts",
      Ceramics: "design-decorative-arts",
      Glass: "design-decorative-arts",
      Silver: "design-decorative-arts",
      Design: "design-decorative-arts",
      Sculpture: "sculpture",
      Other: "antiques",
    } as Readonly<Record<string, string>>,
  },
} as const;

export function bidLotCategorySlug(itemType: BidItemType, details: BidItemDetails): string {
  if (itemType !== "object") return BID_LOT_CATEGORY_MAP[itemType].default;
  const subType = details.fields.Object_Type;
  const map = BID_LOT_CATEGORY_MAP.object;
  return (typeof subType === "string" && map.byObjectType[subType]) || map.default;
}

function showValue(field: BidCategoryField, value: BidCategoryValue): string | null {
  if (value === null || value === undefined) return null;
  const text = typeof value === "number" ? String(value) : value.trim();
  if (text === "") return null;
  return field.unit ? `${text} ${field.unit}` : text;
}

/** The category facts a lot starts from, one `Label: value` line each; internal fields never. */
export function bidItemDetailLines(item: Pick<BidItemFacts, "itemType" | "details">): string[] {
  const lines: string[] = [];
  for (const field of BID_CATEGORY_FIELDS[item.itemType]) {
    if (!field.prefill || field.internal) continue;
    const shown = showValue(field, item.details.fields[field.api] ?? null);
    if (shown) lines.push(`${field.label}: ${shown}`);
  }
  return lines;
}

/** What "Offer at auction" fills a Bid item's draft lot with (flow 2.4). */
export type BidLotPrefill = {
  title: string;
  /** The maker, in the lot's artist place. */
  makerName: string;
  /** `Materials`, in the lot's medium. */
  medium: string | null;
  dimensions: string | null;
  year: number | null;
  /** The category facts, one line each. */
  description: string | null;
  provenance: string | null;
  categorySlug: string;
};

export function bidLotPrefill(
  entry: Pick<ArtworkRegisterEntry, "title" | "dimensions" | "year"> & { bidItem: BidItemFacts },
): BidLotPrefill {
  const { bidItem } = entry;
  const lines = bidItemDetailLines(bidItem);
  return {
    title: entry.title,
    makerName: bidItem.maker?.trim() || UNKNOWN_MAKER,
    medium: bidItem.details.materials,
    dimensions: entry.dimensions,
    year: entry.year,
    description: lines.length > 0 ? lines.join("\n") : null,
    provenance: bidItem.details.provenance,
    categorySlug: bidLotCategorySlug(bidItem.itemType, bidItem.details),
  };
}

/**
 * Why a Bid item cannot be offered at auction beyond the place rules of an original: restricted
 * material not cleared for its value. Empty when it may go. A Bid item with no facts in the
 * register (never expected: only the catalogue sync registers objects) is blocked, since nobody
 * can tell whether its material is restricted.
 */
export function bidItemOfferBlockers(item: BidItemFacts | null | undefined): LockMessage[] {
  if (!item) return [lockMessage("restricted_material")];
  return restrictedMaterialBlocks(item) ? [lockMessage("restricted_material")] : [];
}

/* ------------------------------------------------------------------------------------------ */
/* LAX-owned fields written to Zoho                                                            */
/* ------------------------------------------------------------------------------------------ */

/** Zoho's single-line text limit. */
const ZOHO_TEXT_MAX = 255;

function clip(text: string): string {
  return [...text].slice(0, ZOHO_TEXT_MAX).join("");
}

/** The consignor as LAX holds it (the consignor link), with the client's name. */
export type ConsignorForZoho = { kind: "lax" } | { kind: "client"; partyId: string; name: string };

/**
 * `LAX_Consignor`: the client's name and LAX client reference (their LAX Admin client id), or
 * LAX's own stock; null (empty in Zoho) while no consignor is set.
 */
export function laxConsignorText(consignor: ConsignorForZoho | null): string | null {
  if (!consignor) return null;
  if (consignor.kind === "lax") return "LAX owns this item";
  const name = consignor.name.replace(/\s+/g, " ").trim() || "Client";
  return clip(`${name} (LAX client ${consignor.partyId})`);
}

const POUNDS = /^\d{1,12}(\.\d{1,2})?$/;

function wholeMoney(amount: string, currency: string): string | null {
  if (!POUNDS.test(amount)) return null;
  const value = Number(amount);
  const fraction = Number.isInteger(value) ? 0 : 2;
  try {
    return new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency,
      minimumFractionDigits: fraction,
      maximumFractionDigits: fraction,
    }).format(value);
  } catch {
    return null;
  }
}

/**
 * `LAX_Estimate`: the open lot's estimate and its sale day, "£2,000 – £3,000 (sale 14 Dec)" (the
 * kit's estimate wording, spaced en dash, CSW-104); null (empty in Zoho) when the item is not in a
 * sale or the lot has no estimate yet. The reserve is never sent.
 */
export function laxEstimateText(input: {
  estimate: { low: string; high: string; currency?: string | null } | null;
  saleStartsAt: Date | null;
}): string | null {
  const { estimate } = input;
  if (!estimate) return null;
  const currency = estimate.currency?.trim() || "GBP";
  const low = wholeMoney(estimate.low, currency);
  const high = wholeMoney(estimate.high, currency);
  if (!low || !high) return null;
  const range = low === high ? low : `${low} – ${high}`;
  if (!input.saleStartsAt) return clip(range);
  const day = formatDayMonthOnly(input.saleStartsAt, LONDON_TIME_ZONE);
  return clip(`${range} (sale ${day})`);
}
