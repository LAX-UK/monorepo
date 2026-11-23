import { escapeCoqlString, formatCoqlTime } from "../artwork/coql.js";

/** Zoho's largest COQL page. The first full pass is sized against it (design 2.5). */
export const CATALOGUE_COQL_PAGE_SIZE = 200;

const PRINT_RUN_FIELDS = [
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
].join(", ");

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

export type CatalogueModuleName = "Products" | "Print_Products";

const FIELDS: Record<CatalogueModuleName, string> = {
  Products: ORIGINAL_FIELDS,
  Print_Products: PRINT_RUN_FIELDS,
};

/**
 * One page of records by Modified_Time, oldest first, `id` breaking ties so the order is total.
 * Reads are keyed (`>=` or `>` a time reached, always from offset 0), never offset over a set that
 * can change between pages: a record saved while a pass reads moves to a later time and is read
 * again there, instead of shifting every later record past the next offset.
 */
export function catalogueModifiedFromQuery(
  module: CatalogueModuleName,
  from: Date | null,
  comparison: ">=" | ">",
  pageSize: number = CATALOGUE_COQL_PAGE_SIZE,
): string {
  const at = formatCoqlTime(from ?? new Date(0));
  return `select ${FIELDS[module]} from ${module} where Modified_Time ${comparison} '${at}' order by Modified_Time asc, id asc limit 0, ${pageSize}`;
}

/**
 * Records saved in one second, by id, from an offset: only used when more than a page of records
 * share that second. A record leaving the set was saved again (a later time, read later); one
 * joining it only repeats a record already read, which the reader drops.
 */
export function catalogueModifiedAtQuery(
  module: CatalogueModuleName,
  at: Date,
  offset: number,
  pageSize: number = CATALOGUE_COQL_PAGE_SIZE,
): string {
  return `select ${FIELDS[module]} from ${module} where Modified_Time = '${formatCoqlTime(at)}' order by id asc limit ${offset}, ${pageSize}`;
}

export function catalogueRecordByIdQuery(module: CatalogueModuleName, id: string): string {
  return `select ${FIELDS[module]} from ${module} where id = '${escapeCoqlString(id)}' limit 1`;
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
