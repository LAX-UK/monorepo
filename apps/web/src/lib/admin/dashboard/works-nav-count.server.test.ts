import { EMPTY_ADMIN_NAV_COUNTS } from "@/lib/data/http/admin-nav-counts.types";
import type { AdminWorkItem } from "@/lib/data/http/admin-work-items.schema";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const getAdminWorkItems = vi.fn();
vi.mock("@/lib/data/http/admin-work-items.server", () => ({
  getAdminWorkItems: (...args: unknown[]) => getAdminWorkItems(...args),
}));

import { withWorksNavCount } from "./works-nav-count.server";

const now = new Date("2026-12-21T10:00:00.000Z");

function item(id: string, dueAt: string | null, domain: AdminWorkItem["domain"] = "finance") {
  return {
    id,
    kind: "payment_manual_review",
    domain,
    title: id,
    href: `/admin/payments/${id}`,
    createdAt: "2026-12-01T10:00:00.000Z",
    sourceUpdatedAt: "2026-12-01T10:00:00.000Z",
    severity: "medium",
    subtitle: null,
    hint: null,
    saleId: null,
    dueAt,
    assignedToUserId: "me",
    heldPayment: null,
    actions: [],
  } as AdminWorkItem;
}

const response = (items: AdminWorkItem[], nextCursor: string | null = null, total?: number) => {
  const byDomain: Record<string, number> = {};
  for (const { domain } of items) byDomain[domain] = (byDomain[domain] ?? 0) + 1;
  if (total !== undefined) byDomain.finance = total;
  return { items, nextCursor, counts: { total: total ?? items.length, urgent: 0, byDomain } };
};

beforeEach(() => {
  getAdminWorkItems.mockReset();
});

describe("withWorksNavCount", () => {
  it("asks for the items assigned to this person, the dashboard's Mine filter", async () => {
    getAdminWorkItems.mockResolvedValue(response([]));
    await withWorksNavCount(EMPTY_ADMIN_NAV_COUNTS, "staff", ["administrator"], now);
    expect(getAdminWorkItems).toHaveBeenCalledWith({ limit: 50, assignment: "mine" });
  });

  it("counts them, and the overdue ones", async () => {
    getAdminWorkItems.mockResolvedValue(
      response([
        item("a", null),
        item("b", "2026-12-22T10:00:00.000Z"),
        item("c", "2026-12-20T10:00:00.000Z"),
      ]),
    );
    const counts = await withWorksNavCount(EMPTY_ADMIN_NAV_COUNTS, "staff", ["administrator"], now);
    expect(counts.worksAssignedToYou).toBe(3);
    expect(counts.worksOverdueForYou).toBe(1);
  });

  it("counts from the list's own total, past the first page", async () => {
    getAdminWorkItems.mockResolvedValue(response([item("a", null)], "next", 120));
    getAdminWorkItems.mockResolvedValueOnce(response([item("a", null)], "next", 120));
    getAdminWorkItems.mockResolvedValueOnce(
      response([item("b", "2026-12-20T10:00:00.000Z")], null, 120),
    );
    const counts = await withWorksNavCount(EMPTY_ADMIN_NAV_COUNTS, "staff", ["administrator"], now);
    expect(counts.worksAssignedToYou).toBe(120);
    expect(counts.worksOverdueForYou).toBe(1);
    expect(getAdminWorkItems).toHaveBeenLastCalledWith({
      limit: 50,
      assignment: "mine",
      cursor: "next",
    });
  });

  it("leaves the count out when the list cannot load", async () => {
    getAdminWorkItems.mockRejectedValue(new Error("down"));
    const counts = await withWorksNavCount(EMPTY_ADMIN_NAV_COUNTS, "staff", ["administrator"], now);
    expect(counts.worksAssignedToYou).toBe(0);
    expect(counts.worksOverdueForYou).toBe(0);
  });

  it("does not ask for anyone who cannot open Works", async () => {
    const counts = await withWorksNavCount(EMPTY_ADMIN_NAV_COUNTS, "client", [], now);
    expect(getAdminWorkItems).not.toHaveBeenCalled();
    expect(counts.worksAssignedToYou).toBe(0);
  });
});
