import type { SaleLensId } from "@/lib/admin/catalog/sales-lenses";

/** Server-side sale list sort keys (admin catalog). */
export type SaleListSortKey =
  | "createdDesc"
  | "createdAsc"
  | "startAsc"
  | "startDesc"
  | "endAsc"
  | "endDesc";

export const SALE_LIST_SORT_KEYS: readonly SaleListSortKey[] = [
  "createdDesc",
  "createdAsc",
  "startAsc",
  "startDesc",
  "endAsc",
  "endDesc",
];

export function isSaleListSortKey(value: string | undefined): value is SaleListSortKey {
  return value != null && (SALE_LIST_SORT_KEYS as readonly string[]).includes(value);
}

export const SALE_LIST_SORT_LABELS: Record<SaleListSortKey, string> = {
  createdDesc: "Newest added",
  createdAsc: "Oldest added",
  startAsc: "Starting soonest",
  startDesc: "Starting latest",
  endAsc: "Ending soonest",
  endDesc: "Ends latest first",
};

/** A sortable column of the Sales list, with the key that sorts it each way. */
export const SALE_SORT_COLUMNS = {
  starts: { asc: "startAsc", desc: "startDesc" },
  ends: { asc: "endAsc", desc: "endDesc" },
  added: { asc: "createdAsc", desc: "createdDesc" },
} as const satisfies Record<string, Record<"asc" | "desc", SaleListSortKey>>;

export type SaleSortColumnId = keyof typeof SALE_SORT_COLUMNS;

/**
 * The order each tab opens in, always a column the table shows: All by start, newest first;
 * Upcoming by start, soonest first; Live by end, soonest first; Ended by end, newest first;
 * Drafts by when they were added; Cancelled by start, newest first.
 */
export const SALE_LENS_DEFAULT_SORT: Record<SaleLensId, SaleListSortKey> = {
  all: "startDesc",
  drafts: "createdDesc",
  upcoming: "startAsc",
  live: "endAsc",
  ended: "endDesc",
  cancelled: "startDesc",
};

/** The column and direction a sort key shows in the table header. */
export function saleSortColumnOf(key: SaleListSortKey): {
  columnId: SaleSortColumnId;
  direction: "asc" | "desc";
} {
  for (const [columnId, keys] of Object.entries(SALE_SORT_COLUMNS) as [
    SaleSortColumnId,
    Record<"asc" | "desc", SaleListSortKey>,
  ][]) {
    if (keys.asc === key) return { columnId, direction: "asc" };
    if (keys.desc === key) return { columnId, direction: "desc" };
  }
  return { columnId: "added", direction: "desc" };
}

/** The sort key for a column header click; null for a column the server cannot sort. */
export function saleSortKeyOf(columnId: string, direction: "asc" | "desc"): SaleListSortKey | null {
  const keys = (SALE_SORT_COLUMNS as Record<string, Record<"asc" | "desc", SaleListSortKey>>)[
    columnId
  ];
  return keys ? keys[direction] : null;
}
