import {
  type StaffSurface,
  SurfaceLegalEntityAccessPolicy,
  type ZohoConnectionRegistry,
  type ZohoConnectionSummary,
} from "@auction/finance-runtime";
import { describe, expect, it, vi } from "vitest";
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
  surface: StaffSurface = "bid_admin",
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
    new SurfaceLegalEntityAccessPolicy(),
    surface,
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
  });

  it("removes a leftover connection and audits it even when Books is not configured", async () => {
    const log = { info: vi.fn(), error: vi.fn() };
    const disconnected: unknown[] = [];
    const removedIds: string[] = [];
    const service = new AdminBooksConnectionApplicationService(
      null,
      {
        connect: async () => ({ replacedOrganizationIds: [] }),
        list: async () => [],
        disconnect: async (id: string) => {
          removedIds.push(id);
          return true;
        },
      },
      { findById: async () => null },
      { connected: async () => {}, disconnected: async (e) => void disconnected.push(e) },
      new SurfaceLegalEntityAccessPolicy(),
      "bid_admin",
      undefined,
      log,
    );
    const input = { organizationId: "20121345788", actorUserId: "u" };
    expect(await service.disconnect(input)).toEqual({ ok: true });
    expect(removedIds).toEqual(["20121345788"]);
    expect(disconnected).toEqual([{ ...input, legalEntity: null }]);
    expect(log.info).toHaveBeenCalledWith(input, "books_connection.disconnected");
    expect(log.error).not.toHaveBeenCalled();
  });

  it("audits a disconnect with the company the removed connection belonged to", async () => {
    const disconnected = vi.fn(async () => {});
    const service = new AdminBooksConnectionApplicationService(
      null,
      {
        connect: async () => ({ replacedOrganizationIds: [] }),
        list: async () => [row()],
        disconnect: async () => true,
      },
      { findById: async () => null },
      { connected: async () => {}, disconnected },
      new SurfaceLegalEntityAccessPolicy(),
      "bid_admin",
    );
    await service.disconnect({ organizationId: "20121345788", actorUserId: "u" });
    expect(disconnected).toHaveBeenCalledWith({
      organizationId: "20121345788",
      actorUserId: "u",
      legalEntity: "london_auction_xchange",
    });
  });

  it("says the store is unavailable when removing the connection fails, and logs ids only", async () => {
    const log = { info: vi.fn(), error: vi.fn() };
    const service = new AdminBooksConnectionApplicationService(
      null,
      {
        connect: async () => ({ replacedOrganizationIds: [] }),
        list: async () => [],
        disconnect: async () => {
          throw new Error("db down");
        },
      },
      { findById: async () => null },
      { connected: async () => {}, disconnected: async () => {} },
      new SurfaceLegalEntityAccessPolicy(),
      "bid_admin",
      undefined,
      log,
    );
    expect(await service.disconnect({ organizationId: "1", actorUserId: "u" })).toEqual({
      ok: false,
      code: "store_unavailable",
    });
    expect(log.error).toHaveBeenCalledWith(
      { organizationId: "1", actorUserId: "u" },
      "books_connection.disconnect_failed",
    );
    expect(log.info).not.toHaveBeenCalled();
  });

  it("reports a lost audit row through the failure hook and still reports the disconnect done", async () => {
    const failures: [string, string][] = [];
    const service = new AdminBooksConnectionApplicationService(
      null,
      {
        connect: async () => ({ replacedOrganizationIds: [] }),
        list: async () => [],
        disconnect: async () => true,
      },
      { findById: async () => null },
      {
        connected: async () => {},
        disconnected: async () => {
          throw new Error("audit down");
        },
      },
      new SurfaceLegalEntityAccessPolicy(),
      "bid_admin",
      (event, organizationId) => failures.push([event, organizationId]),
    );
    expect(await service.disconnect({ organizationId: "9", actorUserId: "u" })).toEqual({
      ok: true,
    });
    expect(failures).toEqual([["books_connection.disconnected", "9"]]);
  });

  it("flags rows with no legal entity, and every row of an entity that has more than one", async () => {
    const status = await build([
      row({ organizationId: "20000000001" }),
      row({ organizationId: "20000000002", legalEntity: "london_art_exchange" }),
      row({ organizationId: "20000000003", legalEntity: null }),
      row({ organizationId: "20000000004", legalEntity: "london_art_exchange" }),
    ]).getManagement();
    expect(status.connections.map((c) => [c.organizationId, c.orphan])).toEqual([
      ["20000000001", false],
      ["20000000002", true],
      ["20000000003", true],
      ["20000000004", true],
    ]);
  });

  describe("what each read shows", () => {
    const both = [
      row({ organizationId: "20000000001" }),
      row({ organizationId: "20000000002", legalEntity: "london_art_exchange" }),
      row({ organizationId: "20000000003", legalEntity: null }),
    ];

    it("shows the Accounting page one company's row and no orphan: Bid admin, London Auction Xchange", async () => {
      const status = await build(both).getStatus();
      expect(status.connections.map((c) => [c.organizationId, c.legalEntity])).toEqual([
        ["20000000001", "london_auction_xchange"],
      ]);
    });

    it("shows the other surface only its own company, so neither sees the other's row", async () => {
      const status = await build(both, undefined, "lax_admin").getStatus();
      expect(status.connections.map((c) => [c.organizationId, c.legalEntity])).toEqual([
        ["20000000002", "london_art_exchange"],
      ]);
    });

    it("shows the management page both companies and the connection that belongs to none", async () => {
      const status = await build(both).getManagement();
      expect(status.connections.map((c) => c.organizationId)).toEqual([
        "20000000001",
        "20000000002",
        "20000000003",
      ]);
    });
  });
});
