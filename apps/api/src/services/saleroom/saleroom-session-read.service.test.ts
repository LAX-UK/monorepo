import type { ISaleroomSessionRepository } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import type { SaleroomSessionContext } from "./saleroom-session-context.js";
import { SaleroomSessionReadService } from "./saleroom-session-read.service.js";

function createReadService(
  overrides: {
    session?: Awaited<ReturnType<ISaleroomSessionRepository["findBySaleId"]>> | null;
    sale?: { id: string; status: string; deliveryMode: string } | null;
    lots?: Array<{
      id: string;
      lotNumber: number;
      title: string;
      status: "active" | "scheduled" | "ended";
    }>;
  } = {},
) {
  const ctx = {
    saleRepo: {
      findById: vi
        .fn()
        .mockResolvedValue(
          overrides.sale === undefined
            ? { id: "sale-1", status: "active", deliveryMode: "hybrid" }
            : overrides.sale,
        ),
    },
    sessionRepo: {
      findBySaleId: vi.fn().mockResolvedValue(overrides.session ?? null),
    },
    lotRepo: {
      findRunOrderRefsBySaleId: vi.fn().mockResolvedValue(overrides.lots ?? []),
    },
  } as unknown as SaleroomSessionContext;

  return { service: new SaleroomSessionReadService(ctx), ctx };
}

describe("SaleroomSessionReadService.getPublicSessionStatus", () => {
  it("returns nextLotId when session is live", async () => {
    const { service } = createReadService({
      session: {
        id: "session-1",
        saleId: "sale-1",
        status: "live",
        currentLotId: "lot-1",
      } as never,
      lots: [
        { id: "lot-1", lotNumber: 1, title: "Lot 1", status: "active" },
        { id: "lot-2", lotNumber: 2, title: "Lot 2", status: "scheduled" },
        { id: "lot-3", lotNumber: 3, title: "Lot 3", status: "ended" },
      ],
    });

    const status = await service.getPublicSessionStatus("sale-1");
    expect(status).toEqual({
      status: "live",
      currentLotId: "lot-1",
      nextLotId: "lot-2",
      currentLot: { id: "lot-1", lotNumber: 1, title: "Lot 1" },
    });
  });

  it.each(["live", "paused"] as const)(
    "reports no room for a %s session left on a sale that is not active",
    async (status) => {
      const { service } = createReadService({
        session: { id: "session-1", saleId: "sale-1", status, currentLotId: "lot-1" } as never,
        sale: { id: "sale-1", status: "scheduled", deliveryMode: "hybrid" },
        lots: [{ id: "lot-1", lotNumber: 1, title: "Lot 1", status: "active" }],
      });

      expect(await service.getPublicSessionStatus("sale-1")).toEqual({
        status: "none",
        currentLotId: null,
      });
    },
  );

  it("keeps a paused session on an active room sale", async () => {
    const { service } = createReadService({
      session: { id: "session-1", saleId: "sale-1", status: "paused", currentLotId: null } as never,
    });
    const status = await service.getPublicSessionStatus("sale-1");
    expect(status.status).toBe("paused");
  });

  it("omits nextLotId when session is not live or paused", async () => {
    const { service } = createReadService({
      session: {
        id: "session-1",
        saleId: "sale-1",
        status: "ended",
        currentLotId: null,
      } as never,
      lots: [{ id: "lot-1", lotNumber: 1, title: "Lot 1", status: "active" }],
    });

    const status = await service.getPublicSessionStatus("sale-1");
    expect(status).toEqual({ status: "ended", currentLotId: null });
  });
});

describe("SaleroomSessionReadService.getSessionWithRecentEvents leftOpen", () => {
  const NOW = new Date("2026-12-07T12:00:00Z");

  function snapshotService(input: {
    status: "pending" | "live" | "paused" | "ended";
    newestEventAt: Date | null;
    saleEndTime: Date;
  }) {
    const findById = vi.fn().mockResolvedValue({ id: "sale-1", endTime: input.saleEndTime });
    const ctx = {
      sessionRepo: {
        findBySaleId: vi.fn().mockResolvedValue({
          id: "session-1",
          saleId: "sale-1",
          status: input.status,
          startedAt: new Date("2026-12-07T07:00:00Z"),
          createdAt: new Date("2026-12-01T00:00:00Z"),
        }),
        listRecentEvents: vi
          .fn()
          .mockResolvedValue(input.newestEventAt ? [{ occurredAt: input.newestEventAt }] : []),
      },
      saleRepo: { findById },
    } as unknown as SaleroomSessionContext;
    return { service: new SaleroomSessionReadService(ctx, () => NOW), findById };
  }

  it("states how long the room has been quiet and when the sale was due to end", async () => {
    const { service } = snapshotService({
      status: "live",
      newestEventAt: new Date("2026-12-07T08:30:00Z"),
      saleEndTime: new Date("2026-12-07T09:00:00Z"),
    });
    const snapshot = await service.getSessionWithRecentEvents("sale-1");
    expect(snapshot.leftOpen).toEqual({
      idleHours: 3,
      saleEndTime: new Date("2026-12-07T09:00:00Z"),
    });
  });

  it("is null while the room is active", async () => {
    const { service } = snapshotService({
      status: "live",
      newestEventAt: new Date("2026-12-07T11:30:00Z"),
      saleEndTime: new Date("2026-12-07T09:00:00Z"),
    });
    expect((await service.getSessionWithRecentEvents("sale-1")).leftOpen).toBeNull();
  });

  it("is null for an ended session, without reading the sale", async () => {
    const { service, findById } = snapshotService({
      status: "ended",
      newestEventAt: null,
      saleEndTime: new Date("2026-12-07T09:00:00Z"),
    });
    expect((await service.getSessionWithRecentEvents("sale-1")).leftOpen).toBeNull();
    expect(findById).not.toHaveBeenCalled();
  });

  it("measures from the session start when it has no events", async () => {
    const { service } = snapshotService({
      status: "paused",
      newestEventAt: null,
      saleEndTime: new Date("2026-12-07T09:00:00Z"),
    });
    expect((await service.getSessionWithRecentEvents("sale-1")).leftOpen?.idleHours).toBe(5);
  });

  it("has no session and no alert when none exists", async () => {
    const { service } = createReadService();
    expect(await service.getSessionWithRecentEvents("sale-1")).toEqual({
      session: null,
      events: [],
      leftOpen: null,
    });
  });
});
