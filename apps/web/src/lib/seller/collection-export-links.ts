const COLLECTION_EXPORT_PATH = "/collection/export";

function withSearch(path: string, search: URLSearchParams | string): string {
  const query = typeof search === "string" ? search.replace(/^\?/, "") : search.toString();
  return query ? `${path}?${query}` : path;
}

/** The address of the Collection CSV, for the search and period in `search`. */
export function collectionExportHref(search: URLSearchParams | string = ""): string {
  return withSearch(COLLECTION_EXPORT_PATH, search);
}

/**
 * The page a failed Collection export lands on. It keeps the same query, so its "Try again" asks
 * for the same file.
 */
export function collectionExportUnavailableHref(search: URLSearchParams | string = ""): string {
  return withSearch(`${COLLECTION_EXPORT_PATH}/unavailable`, search);
}

/** A page's `searchParams` back as a query, repeated keys kept in order. */
export function searchFromPageParams(
  params: Readonly<Record<string, string | string[] | undefined>>,
): URLSearchParams {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
      search.append(key, item);
    }
  }
  return search;
}
