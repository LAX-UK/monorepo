"use server";

import {
  type AdminRecordSearchOutcome,
  RECORD_SEARCH_SOURCES,
} from "@/server/domain/record-search.vm";
import { fetchAdminJson, loadAdminSession } from "./load-admin-data";

/**
 * ⌘K record search: asks each list the signed-in person may open for its first matches. The
 * permissions come from their session, never from the caller, and shop-api checks them again.
 */
export async function searchAdminRecords(query: string): Promise<AdminRecordSearchOutcome> {
  const q = query.trim();
  if (!q) return { records: [], incomplete: false };
  const session = await loadAdminSession();
  if (session.status !== "ok") return { records: [], incomplete: true };

  const sources = RECORD_SEARCH_SOURCES.filter((source) =>
    source.allowed(session.data.capabilities),
  );
  const found = await Promise.all(
    sources.map(async (source) => {
      const result = await fetchAdminJson<{ items: unknown[] }>(source.path(q));
      return result.status === "ok" ? source.results(result.data.items) : null;
    }),
  );
  return {
    records: found.flatMap((records) => records ?? []),
    incomplete: found.includes(null),
  };
}
