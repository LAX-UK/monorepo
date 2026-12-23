import { beforeEach, describe, expect, it, vi } from "vitest";

const getCurrent = vi.hoisted(() => vi.fn());
const resolveContext = vi.hoisted(() => vi.fn());
const loadWorks = vi.hoisted(() => vi.fn());

vi.mock("@/lib/data/container.server", () => ({
  getServerDataContainer: async () => ({ session: { getCurrent } }),
}));
vi.mock("@/lib/legal-entity/seller-acting-context.server", () => ({
  resolveSellerWorkspaceContext: resolveContext,
  sellerCan: () => true,
}));
vi.mock("@/lib/presenters/workspace-access/workspace-access", () => ({
  workspacePageRefusal: () => null,
}));
vi.mock("@/lib/seller/selling-access.server", () => ({
  sellingAccess: () => ({ canSell: true }),
}));
vi.mock("@/lib/seller/collection.server", () => ({ loadCollectionWorks: loadWorks }));
vi.mock("@/lib/bff/public-origin-url.server", () => ({
  resolvePublicOriginUrl: (path: string) => new URL(path, "https://test.lax.bid/"),
}));

import { GET } from "./route";

const call = () =>
  GET(new Request("https://test.lax.bid/collection/export?scope=all&from=2026-01-01"));
const orgContext = { sellingAsOrganisation: true, sellerEntityId: "le-1", actor: {} };

describe("collection export route", () => {
  beforeEach(() => {
    getCurrent.mockReset();
    resolveContext.mockReset();
    loadWorks.mockReset();
    getCurrent.mockResolvedValue({ role: "user", staffRoles: [] });
    resolveContext.mockResolvedValue(orgContext);
  });

  it("serves the CSV as a download", async () => {
    loadWorks.mockResolvedValue([]);
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="lax-works-/);
  });

  it("sends a failed load to the export unavailable page with the same query, never raw JSON", async () => {
    loadWorks.mockResolvedValue(null);
    const res = await call();
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(
      "https://test.lax.bid/collection/export/unavailable?scope=all&from=2026-01-01",
    );
  });

  it("sends a signed-out person to the same page, which signs them in and back", async () => {
    getCurrent.mockResolvedValue(null);
    const res = await call();
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(
      "https://test.lax.bid/collection/export/unavailable?scope=all&from=2026-01-01",
    );
  });

  it("sends someone who may not see the Collection back to it", async () => {
    resolveContext.mockResolvedValue({ ...orgContext, sellingAsOrganisation: false });
    const res = await call();
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("https://test.lax.bid/collection");
    expect(loadWorks).not.toHaveBeenCalled();
  });
});
