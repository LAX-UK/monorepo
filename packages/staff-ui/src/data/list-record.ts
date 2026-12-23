/*
 * A record opened from a list keeps that list's query in `?list=` (`recordHrefInList`), so the
 * record page can page through the same rows: "‹ 3 of 50 ›" and J/K. These are plain functions,
 * safe on the server and in the browser; `ListRecordPager` draws the result.
 */

/** "‹ 3 of 50 ›" on a record page: its place in the list it was opened from. */
export type ListRecordPagerModel = {
  position: number;
  total: number;
  previousHref: string | null;
  nextHref: string | null;
  /** The list's query; the pager keeps it on the previous and next records. */
  listQuery: string;
};

/** The record's place among the list's rows, or null when it is not among them. */
export function listRecordPager(
  ids: readonly string[],
  currentId: string,
  recordHref: (id: string) => string,
  listQuery: string,
): ListRecordPagerModel | null {
  const index = ids.indexOf(currentId);
  if (index < 0) return null;
  const previous = ids[index - 1];
  const next = ids[index + 1];
  return {
    position: index + 1,
    total: ids.length,
    previousHref: previous ? recordHref(previous) : null,
    nextHref: next ? recordHref(next) : null,
    listQuery,
  };
}

/**
 * The pager for a record opened from a list: loads that list's rows with the same query and
 * finds the record among them. Null when the page was opened on its own, the list cannot be
 * loaded, or the record is not on that page of the list; the page then shows no pager.
 */
export async function loadListRecordPager({
  listQuery,
  currentId,
  recordHref,
  loadIds,
}: {
  /** The record's `?list=` (`listQueryFromRecord`); null when opened on its own. */
  listQuery: string | null;
  currentId: string;
  recordHref: (id: string) => string;
  /** The ids of the list's rows for this query, in the order the list shows them. */
  loadIds: (listSearch: Record<string, string>) => Promise<readonly string[]>;
}): Promise<ListRecordPagerModel | null> {
  if (!listQuery) return null;
  const listSearch = Object.fromEntries(new URLSearchParams(listQuery));
  const ids = await loadIds(listSearch).catch(() => null);
  if (!ids) return null;
  return listRecordPager(ids, currentId, recordHref, listQuery);
}
