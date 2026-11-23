import type { ArtworkRegisterEntry } from "./entry.js";
import { BID_ITEM_TYPES, ITEM_TYPES, type ItemType } from "./item-type.js";

/**
 * Each piece of information has one owner; the owner's value always wins and the other system
 * shows a copy. Zoho owns the catalogue and back office; LAX owns where a piece is sold.
 *
 * The stock code is LAX-owned: LAX issues every number (Zoho never does), so a stock code edited
 * in Zoho is a conflict for staff to look at, never a silent change of identity.
 */
export const FIELD_OWNERS = {
  title: "zoho",
  artist: "zoho",
  medium: "zoho",
  dimensions: "zoho",
  year: "zoho",
  imageRefs: "zoho",
  catalogueStatus: "zoho",
  zohoPrice: "zoho",
  stockCode: "lax",
  kind: "lax",
  sourceOriginalId: "lax",
  offerState: "lax",
} as const;

export type RegisterField = keyof typeof FIELD_OWNERS;
export type FieldOwner = (typeof FIELD_OWNERS)[RegisterField];

export const REGISTER_FIELDS = Object.keys(FIELD_OWNERS) as RegisterField[];

type FieldsOwnedBy<O extends FieldOwner> = {
  [F in RegisterField]: (typeof FIELD_OWNERS)[F] extends O ? F : never;
}[RegisterField];

export type ZohoOwnedField = FieldsOwnedBy<"zoho">;
export type LaxOwnedField = FieldsOwnedBy<"lax">;

export const ZOHO_OWNED_FIELDS = REGISTER_FIELDS.filter(
  (field): field is ZohoOwnedField => FIELD_OWNERS[field] === "zoho",
);
export const LAX_OWNED_FIELDS = REGISTER_FIELDS.filter(
  (field): field is LaxOwnedField => FIELD_OWNERS[field] === "lax",
);

export function ownerOf(field: RegisterField): FieldOwner {
  return FIELD_OWNERS[field];
}

/**
 * The register fields a lax.art listing or a Bid lot copies from Zoho. A change to one of these
 * is announced (`artwork_register.catalogue_changed`) so staff can decide whether the copies follow.
 * The status and Zoho's price are shown beside LAX's own values but are not copied.
 */
export const CATALOGUE_FIELDS = [
  "title",
  "artist",
  "medium",
  "dimensions",
  "year",
  "imageRefs",
] as const satisfies readonly ZohoOwnedField[];
export type CatalogueField = (typeof CATALOGUE_FIELDS)[number];

export function isCatalogueField(field: string): field is CatalogueField {
  return (CATALOGUE_FIELDS as readonly string[]).includes(field);
}

/** The value of each register field as a plain, comparable value. */
export type RegisterFieldValues = {
  title: ArtworkRegisterEntry["title"];
  artist: ArtworkRegisterEntry["artist"];
  medium: ArtworkRegisterEntry["medium"];
  dimensions: ArtworkRegisterEntry["dimensions"];
  year: ArtworkRegisterEntry["year"];
  imageRefs: ArtworkRegisterEntry["imageRefs"];
  catalogueStatus: ArtworkRegisterEntry["catalogueStatus"];
  zohoPrice: ArtworkRegisterEntry["zohoPrice"];
  stockCode: ArtworkRegisterEntry["stockCode"];
  kind: ArtworkRegisterEntry["kind"];
  sourceOriginalId: ArtworkRegisterEntry["sourceOriginalId"];
  /** The state alone: Zoho sees where a piece is offered, not the product-side reference. */
  offerState: ArtworkRegisterEntry["offer"]["state"];
};

export function registerFieldValue<F extends RegisterField>(
  entry: ArtworkRegisterEntry,
  field: F,
): RegisterFieldValues[F] {
  const values: RegisterFieldValues = {
    title: entry.title,
    artist: entry.artist,
    medium: entry.medium,
    dimensions: entry.dimensions,
    year: entry.year,
    imageRefs: entry.imageRefs,
    catalogueStatus: entry.catalogueStatus,
    zohoPrice: entry.zohoPrice ?? null,
    stockCode: entry.stockCode,
    kind: entry.kind,
    sourceOriginalId: entry.sourceOriginalId,
    offerState: entry.offer.state,
  };
  return values[field];
}

/**
 * A change reported by Zoho for one Product: the fields that changed, already mapped to register
 * fields, and the time Zoho recorded the change.
 */
export type ZohoChange = {
  zohoProductId: string;
  modifiedAt: Date;
  fields: Partial<RegisterFieldValues>;
};

/**
 * What a conflict can be about: a LAX-owned field Zoho changed, or the Status LAX would have
 * written over a value staff set in Zoho. The Status is Zoho's to hold, so it is never applied
 * from Zoho or forced from LAX; staff see both sides.
 */
export type RegisterConflictField = LaxOwnedField | "catalogueStatus";

export type FieldConflict = {
  field: LaxOwnedField;
  zohoValue: unknown;
  laxValue: unknown;
};

export type ReconcileResult = {
  /** Zoho-owned fields whose value differs, to be applied. */
  apply: Partial<Pick<RegisterFieldValues, ZohoOwnedField>>;
  /** LAX-owned fields Zoho changed. Never applied; staff decide. */
  conflicts: FieldConflict[];
  /** True when the entry already holds a newer or equal change from Zoho: nothing to do. */
  stale: boolean;
};

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) return false;
  return keys.every((key) => key in right && sameValue(left[key], right[key]));
}

/**
 * Decides what to do with a change from Zoho. Zoho-owned fields that differ are applied; a
 * LAX-owned field that differs becomes a conflict and is never applied; values that already
 * match are skipped, and a change no newer than the last one applied is ignored, so a notice that
 * arrives twice, or late, changes nothing.
 */
export function reconcileZohoChange(
  entry: ArtworkRegisterEntry,
  change: ZohoChange,
): ReconcileResult {
  if (entry.zohoModifiedAt && change.modifiedAt.getTime() <= entry.zohoModifiedAt.getTime()) {
    return { apply: {}, conflicts: [], stale: true };
  }

  const apply: Record<string, unknown> = {};
  const conflicts: FieldConflict[] = [];

  for (const field of REGISTER_FIELDS) {
    if (!(field in change.fields)) continue;
    const incoming = change.fields[field];
    if (incoming === undefined) continue;
    const current = registerFieldValue(entry, field);
    if (sameValue(incoming, current)) continue;

    if (FIELD_OWNERS[field] === "zoho") {
      apply[field] = incoming;
    } else {
      conflicts.push({ field: field as LaxOwnedField, zohoValue: incoming, laxValue: current });
    }
  }

  return {
    apply: apply as ReconcileResult["apply"],
    conflicts,
    stale: false,
  };
}

/**
 * The LAX-owned fields where Zoho's value can be taken over. The stock code is a plain value LAX
 * can change; where an artwork is offered, and the identity facts behind it, are set in LAX only,
 * so the answer there is always to keep LAX's value and send it back to Zoho. A Status conflict is
 * never accepted: Zoho's Status already stands, and LAX does not force its own over it.
 */
export const ZOHO_ACCEPTABLE_FIELDS = ["stockCode"] as const satisfies readonly LaxOwnedField[];

export function canAcceptZohoValue(field: RegisterConflictField): boolean {
  return (ZOHO_ACCEPTABLE_FIELDS as readonly RegisterConflictField[]).includes(field);
}

/*
 * Zoho CRM as catalogue master: who owns each Zoho field, per module and item type.
 *
 * Zoho owns what an item is (catalogue fields staff edit in Zoho; LAX copies them read-only).
 * LAX owns what happens to it (the `LAX_*` fields, identity codes and counters, written by LAX and
 * read-only in Zoho for every profile but the integration user). `Status` on `Products` is the one
 * guarded shared field (compare-and-set). `isNew` marks a field a Zoho admin must create; LAX
 * never creates Zoho fields.
 */

/** Who may change a Zoho field. */
export type ZohoFieldOwner = "zoho" | "lax" | "guarded";

export type ZohoFieldRule = {
  owner: ZohoFieldOwner;
  /** True for a field that does not exist in Zoho today. */
  isNew: boolean;
  /** `Products` only: the item types the field belongs to. */
  itemTypes?: readonly ItemType[];
  /**
   * `Print_Products` only: who owned the field before the catalogue flip (LAX mirrored the print
   * group to Zoho). Null for a field that did not exist.
   */
  ownerBeforeFlip?: "zoho" | "lax" | null;
};

const ARTWORK_ONLY: readonly ItemType[] = ["artwork"];
const BID_ONLY: readonly ItemType[] = BID_ITEM_TYPES;
const ALL_ITEMS: readonly ItemType[] = ITEM_TYPES;

const zoho = (isNew: boolean, itemTypes: readonly ItemType[] = ALL_ITEMS): ZohoFieldRule => ({
  owner: "zoho",
  isNew,
  itemTypes,
});
const lax = (isNew: boolean, itemTypes: readonly ItemType[] = ALL_ITEMS): ZohoFieldRule => ({
  owner: "lax",
  isNew,
  itemTypes,
});
const run = (
  owner: "zoho" | "lax",
  isNew: boolean,
  ownerBeforeFlip: "zoho" | "lax" | null,
): ZohoFieldRule => ({ owner, isNew, ownerBeforeFlip });
const laxModule = (isNew: boolean): ZohoFieldRule => ({ owner: "lax", isNew });

const WATCH: readonly ItemType[] = ["watch"];
const JEWELLERY: readonly ItemType[] = ["jewellery"];
const OBJECT: readonly ItemType[] = ["object"];

/** `Products`: originals (1.1), Bid items (1.2) and their category fields (section 5). */
const PRODUCTS_FIELDS = {
  Product_Name: zoho(false),
  Year: zoho(false),
  Dimensions: zoho(false),
  Unit_Price: zoho(false),
  /** The record image and attachments (existing image sync). */
  Record_Image: zoho(false),
  Item_Type: zoho(true),
  Artist: zoho(false, ARTWORK_ONLY),
  Medium: zoho(false, ARTWORK_ONLY),
  Collection_Code: zoho(true, ARTWORK_ONLY),
  Materials: zoho(true, BID_ONLY),
  Maker: zoho(true, BID_ONLY),
  Maker_Code: zoho(true, BID_ONLY),
  Condition_Summary: zoho(true, BID_ONLY),
  Provenance: zoho(true, BID_ONLY),
  Restricted_Material: zoho(true, BID_ONLY),
  Proposed_Consignor: zoho(true, BID_ONLY),
  Watch_Model: zoho(true, WATCH),
  Watch_Reference: zoho(true, WATCH),
  Serial_Number: zoho(true, WATCH),
  Movement: zoho(true, WATCH),
  Case_Material: zoho(true, WATCH),
  Case_Diameter_mm: zoho(true, WATCH),
  Bracelet_Strap: zoho(true, WATCH),
  Box_And_Papers: zoho(true, WATCH),
  Service_History: zoho(true, WATCH),
  Jewellery_Type: zoho(true, JEWELLERY),
  Metal: zoho(true, JEWELLERY),
  Hallmark: zoho(true, JEWELLERY),
  Gemstones: zoho(true, JEWELLERY),
  Total_Carat_Weight: zoho(true, JEWELLERY),
  Gem_Certificate: zoho(true, JEWELLERY),
  Ring_Size: zoho(true, JEWELLERY),
  Weight_g: zoho(true, JEWELLERY),
  Object_Type: zoho(true, OBJECT),
  Period: zoho(true, OBJECT),
  Origin: zoho(true, OBJECT),
  Marks: zoho(true, OBJECT),
  Weight_kg: zoho(true, OBJECT),
  Status: { owner: "guarded", isNew: false, itemTypes: ALL_ITEMS },
  Reference_Stock_Code: lax(false),
  LAX_Listing: lax(false),
  LAX_Listing_Detail: lax(false),
  LAX_Listing_Link: lax(false),
  LAX_Listing_Updated: lax(false),
  LAX_Location: lax(false),
  LAX_Sync_State: lax(true),
  LAX_Sync_Issue: lax(true),
  LAX_Consignor: lax(true, BID_ONLY),
  LAX_Estimate: lax(true, BID_ONLY),
} as const satisfies Record<string, ZohoFieldRule>;

/** `Print_Products`: one record per print run (1.3). */
const PRINT_PRODUCTS_FIELDS = {
  Name: run("zoho", false, "zoho"),
  Linked_Original_Artwork: run("zoho", false, "lax"),
  Run_Role: run("zoho", true, null),
  Main_Print_Run: run("zoho", true, null),
  Edition_Type: run("zoho", false, "lax"),
  Total_Edition_Quantity: run("zoho", false, "lax"),
  Collector_Allocation: run("zoho", false, "lax"),
  Artist_Allocation: run("zoho", false, "lax"),
  LAX_Allocation: run("zoho", false, "lax"),
  Open_Ratio_Collector: run("zoho", true, null),
  Open_Ratio_Artist: run("zoho", true, null),
  Open_Ratio_LAX: run("zoho", true, null),
  Print_Size: run("zoho", true, null),
  Print_Paper: run("zoho", true, null),
  Frames_Offered: run("zoho", true, null),
  Base_Price: run("zoho", true, null),
  Proofs_AP: run("zoho", true, null),
  Proofs_PP: run("zoho", true, null),
  Proofs_HC: run("zoho", true, null),
  Proofs_BAT: run("zoho", true, null),
  Print_Group_ID: run("lax", false, "lax"),
  LAX_Run_Ref: run("lax", true, null),
  Print_Sold: run("lax", false, "lax"),
  LAX_Listing: run("lax", true, null),
  LAX_Listing_Link: run("lax", true, null),
  LAX_Listing_Updated: run("lax", true, null),
  LAX_Stock_Available: run("lax", true, null),
  LAX_First_Sale: run("lax", true, null),
  LAX_Highest_Number_Allocated: run("lax", true, null),
  LAX_Allocated_COL: run("lax", true, null),
  LAX_Allocated_ART: run("lax", true, null),
  LAX_Allocated_LAX: run("lax", true, null),
  LAX_Price_Floor: run("lax", true, null),
  LAX_Sync_State: run("lax", true, null),
  LAX_Sync_Issue: run("lax", true, null),
  LAX_Edition_Facts: run("lax", true, null),
} as const satisfies Record<string, ZohoFieldRule>;

/** `Edition_Ledgers`: one counter record per run, LAX-owned (1.4). */
const EDITION_LEDGERS_FIELDS = {
  LAX_Mirror_Key: laxModule(false),
  Linked_Print_Product_Group: laxModule(false),
  Total_Edition: laxModule(false),
  Assigned_To_Client: laxModule(false),
  Assigned_To_Artist: laxModule(false),
  Assigned_To_LAX: laxModule(false),
  Print_Sold: laxModule(false),
  Held_For_Collector: laxModule(true),
} as const satisfies Record<string, ZohoFieldRule>;

/** `Print_SKUs`: LAX-written index of the Zoho-defined offer (1.5). */
const PRINT_SKUS_FIELDS = {
  SKU: laxModule(false),
  Linked_Print_Product_Group: laxModule(false),
  Size: laxModule(false),
  Paper: laxModule(false),
  Frame: laxModule(false),
  Allocation_Bucket: laxModule(false),
  Edition_Type: laxModule(false),
} as const satisfies Record<string, ZohoFieldRule>;

export const ZOHO_FIELD_OWNERSHIP = {
  Products: PRODUCTS_FIELDS,
  Print_Products: PRINT_PRODUCTS_FIELDS,
  Edition_Ledgers: EDITION_LEDGERS_FIELDS,
  Print_SKUs: PRINT_SKUS_FIELDS,
} as const;

export type ZohoCatalogueModule = keyof typeof ZOHO_FIELD_OWNERSHIP;
export const ZOHO_CATALOGUE_MODULES = Object.keys(ZOHO_FIELD_OWNERSHIP) as ZohoCatalogueModule[];
export type ZohoModuleField<M extends ZohoCatalogueModule> =
  keyof (typeof ZOHO_FIELD_OWNERSHIP)[M] & string;

/**
 * Modules LAX writes that are not catalogue records and keep their existing rules (1.6): they
 * record what happens to an order, and staff keep Zoho's QC steps and `In Transit` there.
 */
export const ZOHO_FULFILMENT_MODULES = ["Framing_Jobs", "Dispatch_Fulfilments"] as const;

/** Modules staff may only read: no create, edit or delete. */
export const ZOHO_STAFF_READ_ONLY_MODULES = [
  "Edition_Ledgers",
  "Print_SKUs",
] as const satisfies readonly ZohoCatalogueModule[];

function rulesOf(module: ZohoCatalogueModule): Record<string, ZohoFieldRule> {
  return ZOHO_FIELD_OWNERSHIP[module];
}

/** The rule for a Zoho field, or null when the field is not in the catalogue matrix. */
export function zohoFieldRule(module: ZohoCatalogueModule, field: string): ZohoFieldRule | null {
  const rules = rulesOf(module);
  return Object.hasOwn(rules, field) ? (rules[field] as ZohoFieldRule) : null;
}

/** Who owns a Zoho field, or null when the field is not in the catalogue matrix. */
export function zohoFieldOwner(module: ZohoCatalogueModule, field: string): ZohoFieldOwner | null {
  return zohoFieldRule(module, field)?.owner ?? null;
}

/**
 * The fields of a module, in table order. For `Products`, pass the item type to get only the
 * fields that belong to it (an original has no `Maker`; a watch has no `Artist`).
 */
export function zohoFieldsFor(module: ZohoCatalogueModule, itemType?: ItemType): string[] {
  return Object.entries(rulesOf(module))
    .filter(([, rule]) => !itemType || !rule.itemTypes || rule.itemTypes.includes(itemType))
    .map(([field]) => field);
}

/** The fields of a module (and item type) that one owner may change. */
export function zohoFieldsOwnedBy(
  owner: ZohoFieldOwner,
  module: ZohoCatalogueModule,
  itemType?: ItemType,
): string[] {
  return zohoFieldsFor(module, itemType).filter((field) => zohoFieldOwner(module, field) === owner);
}

/** The Zoho fields a Zoho admin must create for the catalogue flip. */
export function newZohoFields(module: ZohoCatalogueModule): string[] {
  return zohoFieldsFor(module).filter((field) => zohoFieldRule(module, field)?.isNew === true);
}

/**
 * Who owns a `Print_Products` field given which system is the print catalogue master
 * (`PRINT_CATALOGUE_MASTER`): before the flip LAX mirrors the group, after it Zoho owns the
 * catalogue fields. Null for a field that does not exist before the flip.
 */
export function printProductsFieldOwner(
  field: ZohoModuleField<"Print_Products">,
  master: "lax" | "zoho",
): "zoho" | "lax" | null {
  const rule: ZohoFieldRule = PRINT_PRODUCTS_FIELDS[field];
  return master === "zoho" ? (rule.owner as "zoho" | "lax") : (rule.ownerBeforeFlip ?? null);
}

/*
 * LAX side (1.7): where each copy lives and what staff can edit. Fields copied from Zoho are drawn
 * read-only ("From Zoho", "Open in Zoho") and the admin APIs refuse them for a Zoho-linked record
 * (`managed_in_zoho`).
 */
export const LAX_RECORD_FIELDS = {
  artwork_register: {
    fromZoho: [
      "title",
      "artist",
      "maker",
      "medium",
      "dimensions",
      "year",
      "images",
      "catalogueStatus",
      "zohoPrice",
      "itemType",
      "categoryDetails",
    ],
    laxOwned: ["stockCode", "kind", "offerState", "location", "consignor", "conflicts", "holds"],
  },
  shop_artwork_original: {
    fromZoho: ["title", "artist", "medium", "dimensions", "year", "images"],
    laxOwned: ["price", "description", "seo", "publish"],
  },
  shop_artwork_prints: {
    fromZoho: [
      "title",
      "runRole",
      "mainRunArtworkId",
      "runKind",
      "runSize",
      "allocBuyer",
      "allocArtist",
      "allocLax",
      "openRatio",
      "printSize",
      "printPaper",
      "allowedFrames",
      "printPricePence",
      "proofsKept",
      "sourceOriginalArtworkId",
    ],
    laxOwned: [
      "description",
      "seo",
      "printPriceFloorPence",
      "editionFacts",
      "openRunBatches",
      "publish",
    ],
  },
  shop_edition: {
    fromZoho: [],
    laxOwned: [
      "editionNumber",
      "stockRef",
      "allocation",
      "listingStatus",
      "custodyStatus",
      "storageLocation",
    ],
  },
  lot: {
    fromZoho: ["title", "maker", "categoryDetails"],
    laxOwned: ["estimate", "reserve", "lotNumber", "sale", "description", "conditionReport"],
  },
} as const satisfies Record<string, { fromZoho: readonly string[]; laxOwned: readonly string[] }>;

export type LaxCatalogueRecord = keyof typeof LAX_RECORD_FIELDS;

/** True when a field of a LAX record is a copy of Zoho's, read-only in LAX. */
export function isFromZoho(record: LaxCatalogueRecord, field: string): boolean {
  return (LAX_RECORD_FIELDS[record].fromZoho as readonly string[]).includes(field);
}
