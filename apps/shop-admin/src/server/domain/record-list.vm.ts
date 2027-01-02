import { LIST_QUERY_PARAM, recordHrefInList } from "@auction/staff-ui";
import type { RawSearchParams } from "./list-url-state";

/*
 * Which list a record was opened from, carried on the record's address as `?list=`. The value is
 * that list's own query (view, search, filters, sort and page) plus `via`, the list's path. `via`
 * is there even for a list with nothing chosen, and tells apart lists that open the same kind of
 * record (orders, disputes and delivery quotes all open orders).
 */

const SOURCE_PARAM = "via";

/** A record's address that remembers the list at `listHref` (its path and query). */
export function recordHrefFromList(listHref: string, recordHref: string): string {
  const [path = "", query = ""] = listHref.split("?");
  const params = new URLSearchParams(query);
  params.set(SOURCE_PARAM, path.replace(/^\//, ""));
  return recordHrefInList(recordHref, params.toString());
}

export type RecordListOrigin = {
  /** The list's path without its leading slash, e.g. "orders/delivery-quotes". */
  via: string;
  /** The `?list=` value as given, which the pager keeps on the previous and next records. */
  listQuery: string;
  /** The list's own query, as its page reads it. */
  search: RawSearchParams;
  /** The query to put after the list's path when going back to it, with its "?". */
  suffix: string;
};

/** Reads a record page's `?list=`; null when the record was not opened from a list. */
export function recordListOrigin(params: RawSearchParams | undefined): RecordListOrigin | null {
  const value = params?.[LIST_QUERY_PARAM];
  const listQuery = Array.isArray(value) ? value[0] : value;
  if (!listQuery) return null;
  const list = new URLSearchParams(listQuery);
  const via = list.get(SOURCE_PARAM);
  if (!via) return null;
  list.delete(SOURCE_PARAM);
  const query = list.toString();
  return {
    via,
    listQuery,
    search: Object.fromEntries(list),
    suffix: query ? `?${query}` : "",
  };
}
