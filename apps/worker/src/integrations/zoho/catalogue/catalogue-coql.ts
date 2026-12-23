import { BID_ITEM_ZOHO_FIELDS } from "@auction/artwork-register-contracts";
import { escapeCoqlString, formatCoqlTime } from "../artwork/coql.js";

/** Zoho's largest COQL page. The first full pass is sized against it (design 2.5). */
export const CATALOGUE_COQL_PAGE_SIZE = 200;

/** The `Print_Products` fields the inbound print sync reads (and the migration reads on top of). */
export const CATALOGUE_PRINT_RUN_FIELDS = [
  "id",
  "Name",
  "Linked_Original_Artwork",
  "Run_Role",
  "Main_Print_Run",
  "Edition_Type",
  "Total_Edition_Quantity",
  "Collector_Allocation",
  "Artist_Allocation",
  "LAX_Allocation",
  "Open_Ratio_Collector",
  "Open_Ratio_Artist",
  "Open_Ratio_LAX",
  "Print_Size",
  "Print_Paper",
  "Frames_Offered",
  "Base_Price",
  "Print_Group_ID",
  "LAX_Run_Ref",
  "Modified_Time",
] as const;

const PRINT_RUN_FIELDS = CATALOGUE_PRINT_RUN_FIELDS.join(", ");

const SIBLING_FIELDS = ["id", "Run_Role", "Print_Size", "Print_Paper"].join(", ");

/** The originals' fields: what the artwork sync reads, and `Collection_Code` (design 10.4). */
const ORIGINAL_FIELDS = [
  "id",
  "Product_Name",
  "Reference_Stock_Code",
  "Collection_Code",
  "Artist",
  "Medium",
  "Dimensions",
  "Status",
  "Year",
  "Unit_Price",
  "Modified_Time",
].join(", ");

/**
 * The Products fields with the Bid item ones (PR 5): `Item_Type`, maker, materials, condition,
 * provenance, restricted material, proposed consignor and the category fields of section 5. Only
 * asked for while ZOHO_BID_ITEMS_MODE is not off: COQL refuses the whole query when one field is
 * missing, so an org without them reads as before.
 */
const PRODUCT_WITH_BID_ITEM_FIELDS = [ORIGINAL_FIELDS, ...BID_ITEM_ZOHO_FIELDS].join(", ");

export type CatalogueModuleName = "Products" | "Print_Products";

/** What the Products queries ask for. */
export type CatalogueQueryOptions = { bidItems?: boolean };

function fieldsOf(module: CatalogueModuleName, options: CatalogueQueryOptions): string {
  if (module === "Print_Products") return PRINT_RUN_FIELDS;
  return options.bidItems ? PRODUCT_WITH_BID_ITEM_FIELDS : ORIGINAL_FIELDS;
}

/** Where a keyed read has got to: the last record returned, by (Modified_Time, id). */
export interface CatalogueReadCursor {
  readonly at: Date;
  readonly id: string;
}

/**
 * One page of records by (Modified_Time, id), oldest first, so the order is total. The first page
 * reads from a time, inclusive; every later page reads strictly after the last (time, id) returned,
 * always from offset 0. Nothing pages by offset over a set that can change between pages: a record
 * saved while a pass reads moves to a later key and is read again there, and every record left
 * keeps its key, so none can shift past the cursor. Seconds shared by any number of records page
 * the same way, by id.
 */
export function catalogueModifiedFromQuery(
  module: CatalogueModuleName,
  from: Date | null,
  after: CatalogueReadCursor | null,
  pageSize: number = CATALOGUE_COQL_PAGE_SIZE,
  options: CatalogueQueryOptions = {},
): string {
  const where = after
    ? `(Modified_Time > '${formatCoqlTime(after.at)}' or (Modified_Time = '${formatCoqlTime(after.at)}' and id > '${escapeCoqlString(after.id)}'))`
    : `Modified_Time >= '${formatCoqlTime(from ?? new Date(0))}'`;
  return `select ${fieldsOf(module, options)} from ${module} where ${where} order by Modified_Time asc, id asc limit 0, ${pageSize}`;
}

export function catalogueRecordByIdQuery(
  module: CatalogueModuleName,
  id: string,
  options: CatalogueQueryOptions = {},
): string {
  return `select ${fieldsOf(module, options)} from ${module} where id = '${escapeCoqlString(id)}' limit 1`;
}

/** Every run of one original: the sibling checks (one main run, one size and paper each). */
export function runsOfOriginalQuery(originalId: string): string {
  return `select ${SIBLING_FIELDS} from Print_Products where Linked_Original_Artwork = '${escapeCoqlString(originalId)}' limit 0, ${CATALOGUE_COQL_PAGE_SIZE}`;
}

/**
 * The cheapest read of `Print_Products`: one id. The scope check runs it before a pass so a
 * token without the module's scope stops the pass once, named, instead of failing every page.
 */
export function printProductsScopeProbeQuery(): string {
  return "select id from Print_Products where id is not null limit 0, 1";
}
