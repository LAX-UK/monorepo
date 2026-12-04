/**
 * The request's query string as the page's `searchParams` shape, from the `x-search` header the
 * middleware sets for lot pages. A layout cannot read the query string itself.
 */
export function searchParamsFromHeader(
  search: string | null,
): Record<string, string | string[] | undefined> {
  const out: Record<string, string | string[]> = {};
  for (const [key, value] of new URLSearchParams(search ?? "")) {
    const existing = out[key];
    if (existing === undefined) out[key] = value;
    else out[key] = Array.isArray(existing) ? [...existing, value] : [existing, value];
  }
  return out;
}
