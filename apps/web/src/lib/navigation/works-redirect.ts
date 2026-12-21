import { ADMIN_WORKS_PATH, WORKS_QUERY_KEYS } from "@/lib/navigation/admin-path";

/**
 * Where the work queue's addresses (`?item=`, `?area=`, and `?assignment=`) used to live:
 * old links and bookmarks go to Works with their query kept. Any other query, such as the
 * period choice or the impersonation warning, stays on Home.
 */
export function worksRedirectFor(
  query: Record<string, string | string[] | undefined>,
): string | null {
  if (!WORKS_QUERY_KEYS.some((key) => query[key] !== undefined)) return null;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    for (const entry of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
      params.append(key, entry);
    }
  }
  return `${ADMIN_WORKS_PATH}?${params.toString()}`;
}
