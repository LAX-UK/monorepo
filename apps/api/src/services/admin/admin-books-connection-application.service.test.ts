import type { ZohoConnectionRegistry, ZohoConnectionSummary } from "@auction/finance-runtime";
import { describe, expect, it } from "vitest";
import { AdminBooksConnectionApplicationService } from "./admin-books-connection-application.service.js";

const row = (overrides: Partial<ZohoConnectionSummary> = {}): ZohoConnectionSummary => ({
  organizationId: "20121345788",
  organizationName: "Test Bid Organisation",
  legalEntity: "london_auction_xchange",
  connectedByUserId: "staff-1",
  connectedAt: new Date("2026-12-01T10:00:00.000Z"),
  lastRefreshedAt: new Date("2026-12-02T09:30:00.000Z"),
  status: "healthy",
  lastRefreshErrorCode: null,
  ...overrides,
});

function build(
  rows: ZohoConnectionSummary[],
  users: Record<string, string> = { "staff-1": "Fran" },
) {
  const registry: ZohoConnectionRegistry = {
    connect: async () => ({ replacedOrganizationIds: [] }),
    list: async () => rows,
    disconnect: async () => true,
  };
  return new AdminBooksConnectionApplicationService(
    null,
    registry,
    { findById: async (id: string) => (users[id] ? ({ id, name: users[id] } as never) : null) },
    { connected: async () => {}, disconnected: async () => {} },
  );
}

describe("AdminBooksConnectionApplicationService status", () => {
  it("shows a refresh that is failing with its short code and who connected it", async () => {
    const status = await build([
      row({ status: "needs_reauth", lastRefreshErrorCode: "zoho_books_invalid_grant" }),
    ]).getStatus();
    expect(status.connections[0]).toMatchObject({
      status: "needs_reauth",
      lastRefreshErrorCode: "zoho_books_invalid_grant",
      connectedBy: { id: "staff-1", name: "Fran" },
      lastRefreshedAt: "2026-12-02T09:30:00.000Z",
    });
  });

  it("copes with a person who has gone and with a connection that never refreshed", async () => {
    const status = await build([
      row({ connectedByUserId: "gone", lastRefreshedAt: null }),
    ]).getStatus();
    expect(status.connections[0]).toMatchObject({ connectedBy: null, lastRefreshedAt: null });
  });

  it("reports not configured when there is no connect flow, but still lists what is connected", async () => {
    const service = build([row()]);
    expect(await service.getStatus()).toMatchObject({ configured: false });
    expect((await service.getStatus()).connections).toHaveLength(1);
    expect(
      await service.buildConsentUrl({
        userId: "u",
        sessionId: "s",
        organizationId: "1",
        entity: "x",
      }),
    ).toEqual({
      ok: false,
      code: "not_configured",
    });
    expect(await service.disconnect({ organizationId: "20121345788", actorUserId: "u" })).toEqual({
      ok: false,
      code: "not_configured",
    });
  });

  it("flags rows with no legal entity, and every row of an entity that has more than one", async () => {
    const status = await build([
      row({ organizationId: "20000000001" }),
      row({ organizationId: "20000000002", legalEntity: "london_art_exchange" }),
      row({ organizationId: "20000000003", legalEntity: null }),
      row({ organizationId: "20000000004", legalEntity: "london_art_exchange" }),
    ]).getStatus();
    expect(status.connections.map((c) => [c.organizationId, c.orphan])).toEqual([
      ["20000000001", false],
      ["20000000002", true],
      ["20000000003", true],
      ["20000000004", true],
    ]);
  });
});
