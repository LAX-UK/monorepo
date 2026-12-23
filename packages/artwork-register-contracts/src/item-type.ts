/**
 * What kind of item a Zoho `Products` record is (`Item_Type`). Originals are `Artwork`; watches,
 * jewellery and objects are Bid items. Zoho owns the value; LAX reads it into the register's
 * `item_type` and uses the category code in the Bid item stock code (`LAX-OBJ-{CAT}-…`).
 *
 * Zoho picklist labels can be reworded, so LAX maps the stored values here and never guesses: an
 * unknown value is a hold, not a crash (see `catalogue-holds.ts`).
 */

export const ITEM_TYPES = ["artwork", "watch", "jewellery", "object"] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

/** The non-art item types, offered at auction or in a private sale only. */
export type BidItemType = Exclude<ItemType, "artwork">;
export const BID_ITEM_TYPES = ITEM_TYPES.filter((type): type is BidItemType => type !== "artwork");

/** The `Item_Type` picklist values in Zoho, one per LAX item type. */
export const ZOHO_ITEM_TYPE_VALUES = {
  artwork: "Artwork",
  watch: "Watch",
  jewellery: "Jewellery",
  object: "Object",
} as const satisfies Record<ItemType, string>;

/** The value Zoho is backfilled with before any non-art item is entered. */
export const DEFAULT_ITEM_TYPE: ItemType = "artwork";

/** The `CAT` segment of a Bid item stock code. */
export const OBJECT_CATEGORY_CODES = ["WAT", "JWL", "OBJ"] as const;
export type ObjectCategoryCode = (typeof OBJECT_CATEGORY_CODES)[number];

const CATEGORY_CODE: Record<BidItemType, ObjectCategoryCode> = {
  watch: "WAT",
  jewellery: "JWL",
  object: "OBJ",
};

export function isBidItemType(type: ItemType): type is BidItemType {
  return type !== "artwork";
}

export function objectCategoryCode(type: BidItemType): ObjectCategoryCode {
  return CATEGORY_CODE[type];
}

export function isObjectCategoryCode(value: string): value is ObjectCategoryCode {
  return (OBJECT_CATEGORY_CODES as readonly string[]).includes(value);
}

/**
 * The LAX item type for a Zoho `Item_Type` value. Blank reads as `artwork` (the backfill default);
 * any other value not in the picklist gives null, which the caller turns into a hold.
 */
export function itemTypeFromZoho(value: string | null | undefined): ItemType | null {
  const trimmed = value?.trim() ?? "";
  if (trimmed === "") return DEFAULT_ITEM_TYPE;
  const match = ITEM_TYPES.find((type) => ZOHO_ITEM_TYPE_VALUES[type] === trimmed);
  return match ?? null;
}
