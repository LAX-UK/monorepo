import "server-only";

import {
  type AdminWorkItemsResponse,
  parseAdminWorkItemsResponse,
} from "@/lib/data/http/admin-work-items.schema";
import { authedServerFetch } from "@/lib/data/http/authed-server-fetch";

export type AdminWorkItemsQuery = {
  domain?: string;
  assignment?: "mine" | "unassigned" | "all";
  urgentOnly?: boolean;
  limit?: number;
  cursor?: string;
};

export async function getAdminWorkItems(
  query: AdminWorkItemsQuery = {},
): Promise<AdminWorkItemsResponse> {
  const params = new URLSearchParams();
  if (query.domain) params.set("domain", query.domain);
  if (query.assignment) params.set("assignment", query.assignment);
  if (query.urgentOnly) params.set("urgentOnly", "true");
  if (query.limit != null) params.set("limit", String(query.limit));
  if (query.cursor) params.set("cursor", query.cursor);

  const qs = params.toString();
  const res = await authedServerFetch(`/admin/work-items${qs ? `?${qs}` : ""}`);
  if (!res.ok) {
    throw new Error(`work-items fetch failed: ${res.status}`);
  }
  const body = (await res.json()) as { data?: unknown };
  const parsed = parseAdminWorkItemsResponse(body.data);
  if (!parsed) {
    throw new Error("work-items response invalid");
  }
  return parsed;
}

/**
 * Work assigned to the signed-in person, counted by the API over the whole set and in the areas
 * their roles work in: the same function Home's "All N in Works" uses.
 */
export async function getAdminAssignedWorkCount(): Promise<{ total: number; overdue: number }> {
  const res = await authedServerFetch("/admin/work-items/assigned-count");
  if (!res.ok) {
    throw new Error(`assigned work count failed: ${res.status}`);
  }
  const body = (await res.json()) as { data?: { total?: unknown; overdue?: unknown } };
  const { total, overdue } = body.data ?? {};
  if (typeof total !== "number" || typeof overdue !== "number") {
    throw new Error("assigned work count invalid");
  }
  return { total, overdue };
}
