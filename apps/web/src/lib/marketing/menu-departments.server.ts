import "server-only";

import { CATALOGUE_FETCH_POLICIES, catalogueFetch } from "@/lib/data/http/catalogue-fetch";
import { categoryRowSchema } from "@/lib/data/http/categories.schema";
import { readJsonBody, readListEnvelope } from "@/lib/data/http/envelope";
import { getServerApiBase } from "@/lib/data/http/hc-server";
import type { MenuDepartmentLookup } from "@/lib/marketing/menu-balance";
import { DEPARTMENTS } from "@auction/domain";

/** A hung API call must not hold a socket open; the header's own wait is far shorter. */
const READ_ABORT_MS = 10_000;

/** Department names by category id, from the public categories (the five-minute menu window). */
export async function readMenuDepartmentLookup(): Promise<MenuDepartmentLookup> {
  const res = await catalogueFetch(
    `${getServerApiBase()}/categories`,
    CATALOGUE_FETCH_POLICIES.megaMenu,
    { signal: AbortSignal.timeout(READ_ABORT_MS) },
  );
  if (!res.ok) throw new Error(`Menu categories request failed: ${res.status}`);
  const body = await readJsonBody(res);
  const { rows } = readListEnvelope(body, categoryRowSchema, "GET /categories");
  const labels = new Map(DEPARTMENTS.map((department) => [department.slug, department.label]));
  const lookup = new Map<string, string>();
  for (const category of rows) {
    const label = labels.get(category.slug);
    if (label && !category.archived) lookup.set(category.id, label);
  }
  return lookup;
}
