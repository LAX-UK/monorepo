import { BID_ITEM_TYPES, ITEM_TYPES, type ItemType } from "./item-type.js";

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
  /**
   * True when the design does not give the field's Zoho API name (*(confirm)*): the name here is a
   * placeholder that PR 2's COQL reader must check against the org's field list before use.
   */
  apiNameUnconfirmed?: true;
  /**
   * True for a field being retired: LAX ignores what Zoho holds and staff can no longer edit it
   * (`Artists.Artist_Code2`, retired after the registry backfill, 10.2).
   */
  retired?: true;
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
/** Marks a rule whose Zoho API name the design leaves to confirm. */
const unconfirmed = <R extends ZohoFieldRule>(rule: R): R & { apiNameUnconfirmed: true } => ({
  ...rule,
  apiNameUnconfirmed: true,
});

const WATCH: readonly ItemType[] = ["watch"];
const JEWELLERY: readonly ItemType[] = ["jewellery"];
const OBJECT: readonly ItemType[] = ["object"];

/** `Products`: originals (1.1), Bid items (1.2) and their category fields (section 5). */
const PRODUCTS_FIELDS = {
  Product_Name: zoho(false),
  Year: zoho(false),
  Dimensions: zoho(false),
  Unit_Price: zoho(false),
  /** The record image and attachments (existing image sync). API name not in the design. */
  Record_Image: unconfirmed(zoho(false)),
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
  Proposed_Consignor: unconfirmed(zoho(true, BID_ONLY)),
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
  /** The record name. API name *(confirm)* in the design. */
  Name: unconfirmed(run("zoho", false, "zoho")),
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

/**
 * `Artists`: the artist code fields only (10.2). LAX owns the artist-code registry and writes
 * `Artist_Code1` from it (read-only in Zoho); `Artist_Code2` is retired after the registry backfill.
 * The other `Artists` fields stay Zoho's and are outside this matrix.
 */
const ARTISTS_FIELDS = {
  Artist_Code1: laxModule(false),
  Artist_Code2: { owner: "lax", isNew: false, retired: true },
} as const satisfies Record<string, ZohoFieldRule>;

export const ZOHO_FIELD_OWNERSHIP = {
  Products: PRODUCTS_FIELDS,
  Print_Products: PRINT_PRODUCTS_FIELDS,
  Edition_Ledgers: EDITION_LEDGERS_FIELDS,
  Print_SKUs: PRINT_SKUS_FIELDS,
  Artists: ARTISTS_FIELDS,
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

/** The fields whose Zoho API name must be confirmed against the org before a reader uses it. */
export function unconfirmedZohoApiNames(module: ZohoCatalogueModule): string[] {
  return zohoFieldsFor(module).filter(
    (field) => zohoFieldRule(module, field)?.apiNameUnconfirmed === true,
  );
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
