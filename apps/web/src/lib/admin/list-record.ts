/*
 * A record opened from a list remembers that list: its URL carries the list's query (`?list=`),
 * so the record page pages through the same rows (the kit's `ListRecordPager`) and an old panel
 * link to the list lands on the record instead. Plain functions, safe on the server and in the browser.
 */
import { recordHrefInList } from "@auction/staff-ui";

type Search = Readonly<Record<string, string | readonly string[] | undefined>>;

/** Params that are never part of a list's state: one-off notices and the KPI period. */
const NOT_LIST_STATE = ["error", "success", "period", "list"] as const;

/**
 * The list's own query (view, search, filters, sort, page), without the record-panel param and
 * one-off notices: what a record opened from the list keeps in `?list=`.
 */
export function listQueryOf(search: Search, drop: readonly string[] = []): string {
  const params = new URLSearchParams();
  const skip = new Set<string>([...NOT_LIST_STATE, ...drop]);
  for (const [key, value] of Object.entries(search)) {
    if (skip.has(key) || value === undefined) continue;
    for (const item of typeof value === "string" ? [value] : value) {
      if (item !== "") params.append(key, item);
    }
  }
  return params.toString();
}

/**
 * Where an old panel link (`/admin/lots?lot=ID&status=live`) goes now: the record's page, still
 * in that list. Null when the URL holds no panel param, so the list renders as usual.
 */
export function panelParamRedirect(
  search: Search,
  param: string,
  recordHref: (id: string) => string,
): string | null {
  const raw = search[param];
  const id = (typeof raw === "string" ? raw : raw?.[0])?.trim();
  if (!id) return null;
  return recordHrefInList(recordHref(id), listQueryOf(search, [param]));
}
