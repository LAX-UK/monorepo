import { describe, expect, it } from "vitest";
import { resolveAdminProxyTarget } from "./admin-proxy-policy";

describe("resolveAdminProxyTarget", () => {
  it("maps BFF admin paths to shop-api admin v1", () => {
    const resolved = resolveAdminProxyTarget({
      bffPath: "/api/admin/session",
      shopApiBaseUrl: "http://shop-api:3011",
      method: "GET",
    });
    expect(resolved?.upstreamUrl.pathname).toBe("/admin/v1/session");
    expect(resolved?.requiresRecentAuth).toBe(false);
  });

  it("forwards the query string, which the saved-views list needs to name its list", () => {
    const resolved = resolveAdminProxyTarget({
      bffPath: "/api/admin/saved-views",
      shopApiBaseUrl: "http://shop-api:3011",
      method: "GET",
      search: "?listKey=orders",
    });
    expect(resolved?.upstreamUrl.pathname).toBe("/admin/v1/saved-views");
    expect(resolved?.upstreamUrl.searchParams.get("listKey")).toBe("orders");
  });

  it("does not read a path-like query value as a path segment", () => {
    const resolved = resolveAdminProxyTarget({
      bffPath: "/api/admin/orders",
      shopApiBaseUrl: "http://shop-api:3011",
      method: "GET",
      search: "?q=a/../b",
    });
    expect(resolved?.upstreamUrl.search).toBe("?q=a/../b");
  });

  it("flags finance mutations for recent auth but not GET reads", () => {
    const read = resolveAdminProxyTarget({
      bffPath: "/api/admin/payouts",
      shopApiBaseUrl: "http://shop-api:3011",
      method: "GET",
    });
    expect(read?.requiresRecentAuth).toBe(false);

    const write = resolveAdminProxyTarget({
      bffPath: "/api/admin/payouts/mark-paid",
      shopApiBaseUrl: "http://shop-api:3011",
      method: "POST",
    });
    expect(write?.requiresRecentAuth).toBe(true);
  });

  it.each([
    ["POST", "/api/admin/refunds"],
    ["POST", "/api/admin/refunds/retry"],
    ["POST", "/api/admin/refunds/settled-outside"],
    ["POST", "/api/admin/refunds/replaced"],
    ["POST", "/api/admin/cancellations"],
  ])("requires recent auth for money change %s %s", (method, bffPath) => {
    const resolved = resolveAdminProxyTarget({
      bffPath,
      shopApiBaseUrl: "http://shop-api:3011",
      method,
    });
    expect(resolved?.requiresRecentAuth).toBe(true);
  });

  const ID = "11111111-1111-4111-8111-111111111111";

  it.each([
    ["POST", `/api/admin/returns/${ID}/in-transit`],
    ["POST", `/api/admin/returns/${ID}/receive`],
  ])("does not ask for a recent sign-in to move a return: %s %s", (method, bffPath) => {
    const resolved = resolveAdminProxyTarget({
      bffPath,
      shopApiBaseUrl: "http://shop-api:3011",
      method,
    });
    expect(resolved?.requiresRecentAuth).toBe(false);
  });

  it.each([
    ["POST", `/api/admin/original-sales/${ID}/invoice`],
    ["POST", `/api/admin/sale-authority-requests/${ID}/decision`],
    ["POST", `/api/admin/artworks/${ID}/sale-authority`],
    ["POST", `/api/admin/sale-fees/${ID}/approve`],
  ])("requires recent auth for %s %s", (method, bffPath) => {
    const resolved = resolveAdminProxyTarget({
      bffPath,
      shopApiBaseUrl: "http://shop-api:3011",
      method,
    });
    expect(resolved?.requiresRecentAuth).toBe(true);
  });

  it.each([
    ["POST", "/api/admin/original-sales"],
    ["POST", `/api/admin/artworks/${ID}/publish`],
    ["POST", "/api/admin/artworks/import"],
    ["PUT", "/api/admin/saved-views/order"],
    ["GET", `/api/admin/original-sales/${ID}/invoice`],
  ])("does not require recent auth for %s %s", (method, bffPath) => {
    const resolved = resolveAdminProxyTarget({
      bffPath,
      shopApiBaseUrl: "http://shop-api:3011",
      method,
    });
    expect(resolved?.requiresRecentAuth).toBe(false);
  });

  it("does not require recent auth to list staff", () => {
    const resolved = resolveAdminProxyTarget({
      bffPath: "/api/admin/staff",
      shopApiBaseUrl: "http://shop-api:3011",
      method: "GET",
    });
    expect(resolved?.requiresRecentAuth).toBe(false);
  });

  it("rejects path traversal segments", () => {
    expect(
      resolveAdminProxyTarget({
        bffPath: "/api/admin/clients/../session",
        shopApiBaseUrl: "http://shop-api:3011",
        method: "GET",
      }),
    ).toBeNull();
    expect(
      resolveAdminProxyTarget({
        bffPath: "/api/admin/clients/%2e%2e/session",
        shopApiBaseUrl: "http://shop-api:3011",
        method: "GET",
      }),
    ).toBeNull();
    expect(
      resolveAdminProxyTarget({
        bffPath: "/api/admin/clients/%252e%252e/session",
        shopApiBaseUrl: "http://shop-api:3011",
        method: "GET",
      }),
    ).toBeNull();
  });
});
