import type { AtgSyncQueueProducer } from "@auction/queues";
import { ATG_LIVE_UNAVAILABLE_MESSAGE, type AtgSaleSyncView } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import type { IAtgLinkReader } from "../../repositories/interfaces/atg-link.reader.js";
import type { IAtgSaleSettingsWriter } from "../../repositories/interfaces/atg-sale-settings.writer.js";
import { AtgAdminService } from "./atg-admin.service.js";

const SALE_ID = "11111111-1111-4111-8111-111111111111";
const LOT_ID = "22222222-2222-4222-8222-222222222222";

function view(overrides: Partial<AtgSaleSyncView> = {}): AtgSaleSyncView {
  return {
    saleId: SALE_ID,
    saleStatus: "draft",
    sellingPlatform: "free",
    saleCancelled: false,
    linked: false,
    atgAuctionId: null,
    remoteStatus: null,
    approvedAt: null,
    publishedAt: null,
    closedAt: null,
    lastSyncedAt: null,
    lastPolledAt: null,
    lastError: null,
    saleEndsAt: null,
    settings: { auctionType: "Timed", distribution: "private_test" },
    settingsUpdatedAt: null,
    whiteLabelUrl: null,
    results: [],
    lots: [],
    ...overrides,
  };
}

const NOW = new Date("2026-10-14T09:00:00Z");

function setup(opts: {
  enabled?: boolean;
  sale?: AtgSaleSyncView | null;
  atgLotId?: string | null;
  queueDown?: boolean;
  saveSucceeds?: boolean;
}) {
  const reader: IAtgLinkReader = {
    getSaleView: vi.fn().mockResolvedValue(opts.sale === undefined ? view() : opts.sale),
    findAtgLotId: vi.fn().mockResolvedValue(opts.atgLotId ?? null),
    getSaleOwnership: vi.fn(),
    getSaleOwnerships: vi.fn(),
    getLotAtgState: vi.fn(),
    getLotResults: vi.fn().mockResolvedValue(new Map()),
    getSaleSellingSummaries: vi.fn(),
    getLotSellingSummaries: vi.fn(),
  };
  const queue: AtgSyncQueueProducer = {
    add: opts.queueDown
      ? vi.fn().mockRejectedValue(new Error("ECONNREFUSED"))
      : vi.fn().mockResolvedValue({}),
    getJobState: vi.fn().mockResolvedValue("active"),
    close: vi.fn(),
  };
  const writer: IAtgSaleSettingsWriter = {
    saveSettings: vi.fn().mockResolvedValue(opts.saveSucceeds ?? true),
    saveWhiteLabelUrl: vi.fn().mockResolvedValue(undefined),
  };
  const audit = { info: vi.fn() };
  const service = new AtgAdminService(
    reader,
    writer,
    opts.enabled === false ? null : queue,
    "https://wl.example",
    audit,
    () => NOW,
  );
  return { service, queue, writer, audit, reader };
}

describe("AtgAdminService", () => {
  it("reports status from the flag", () => {
    expect(setup({}).service.status()).toEqual({
      enabled: true,
      whiteLabelBaseUrl: "https://wl.example",
    });
    expect(setup({ enabled: false }).service.status().enabled).toBe(false);
  });

  it("enqueues a deduplicated push job", async () => {
    const { service, queue } = setup({});

    const result = await service.enqueueSaleAction(SALE_ID, "push");

    expect(result).toEqual({ ok: true, jobId: `atg.push-sale__${SALE_ID}` });
    expect(queue.add).toHaveBeenCalledWith(
      "atg.push-sale",
      { saleId: SALE_ID },
      { jobId: `atg.push-sale__${SALE_ID}`, removeOnComplete: true, removeOnFail: true },
    );
  });

  it("returns 503 without touching the queue when disabled", async () => {
    const { service, queue } = setup({ enabled: false });
    const result = await service.enqueueSaleAction(SALE_ID, "push");
    expect(result).toMatchObject({ ok: false, error: { status: 503, code: "atg_disabled" } });
    expect(queue.add).not.toHaveBeenCalled();
  });

  it("returns 404 for unknown sales and 409 when closing an unlinked sale", async () => {
    expect(await setup({ sale: null }).service.enqueueSaleAction(SALE_ID, "publish")).toMatchObject(
      { ok: false, error: { status: 404 } },
    );
    expect(await setup({}).service.enqueueSaleAction(SALE_ID, "close")).toMatchObject({
      ok: false,
      error: { status: 409, code: "not_linked" },
    });
    expect(
      await setup({ sale: view({ linked: true, atgAuctionId: "a" }) }).service.enqueueSaleAction(
        SALE_ID,
        "close",
      ),
    ).toMatchObject({ ok: true });
  });

  it("refuses to push or publish cancelled sales but still lets a linked one be closed", async () => {
    const cancelled = view({ saleCancelled: true, linked: true, atgAuctionId: "a" });
    for (const action of ["push", "publish"] as const) {
      expect(
        await setup({ sale: cancelled }).service.enqueueSaleAction(SALE_ID, action),
      ).toMatchObject({ ok: false, error: { status: 409, code: "sale_cancelled" } });
    }
    expect(
      await setup({ sale: cancelled }).service.enqueueSaleAction(SALE_ID, "close"),
    ).toMatchObject({
      ok: true,
    });
  });

  it("refuses every action once the ATG auction is closed", async () => {
    const closed = view({ linked: true, atgAuctionId: "a", remoteStatus: "closed" });
    for (const action of ["push", "publish", "close"] as const) {
      const { service, queue } = setup({ sale: closed });
      expect(await service.enqueueSaleAction(SALE_ID, action)).toMatchObject({
        ok: false,
        error: { status: 409, code: "atg_closed" },
      });
      expect(queue.add).not.toHaveBeenCalled();
    }
  });

  it("refuses to push or publish a sale that is selling on lax.bid, but still allows close", async () => {
    const onLax = view({
      saleStatus: "scheduled",
      sellingPlatform: "lax",
      linked: true,
      atgAuctionId: "a",
    });
    for (const action of ["push", "publish"] as const) {
      const { service, queue } = setup({ sale: onLax });
      expect(await service.enqueueSaleAction(SALE_ID, action)).toMatchObject({
        ok: false,
        error: { status: 409, code: "sale_on_lax" },
      });
      expect(queue.add).not.toHaveBeenCalled();
    }
    expect(await setup({ sale: onLax }).service.enqueueSaleAction(SALE_ID, "close")).toMatchObject({
      ok: true,
    });
  });

  it("returns 503 queue_unavailable when Redis rejects the job", async () => {
    expect(await setup({ queueDown: true }).service.enqueueSaleAction(SALE_ID, "push")).toEqual({
      ok: false,
      error: {
        status: 503,
        code: "queue_unavailable",
        message: "ATG queue is unavailable. Try again shortly.",
      },
    });
  });

  it("returns selling summaries keyed by id, even while ATG sync is off", async () => {
    const { service, reader } = setup({ enabled: false });
    const summary = {
      sellingPlatform: "atg" as const,
      linked: true,
      remoteStatus: "published" as const,
      approvedAt: null,
      soldLotCount: 0,
    };
    vi.mocked(reader.getSaleSellingSummaries).mockResolvedValue(new Map([["s1", summary]]));
    vi.mocked(reader.getLotSellingSummaries).mockResolvedValue(
      new Map([["l1", { saleId: "s1", sale: summary, lot: null }]]),
    );

    expect(await service.getSaleSellingSummaries(["s1"])).toEqual({ s1: summary });
    expect(await service.getLotSellingSummaries(["l1"])).toEqual({
      l1: { saleId: "s1", sale: summary, lot: null },
    });
  });

  it("reports job state from the queue, or null when ATG is disabled", async () => {
    const { service, queue } = setup({});
    expect(await service.getJobState("job-1")).toBe("active");
    expect(queue.getJobState).toHaveBeenCalledWith("job-1");
    expect(await setup({ enabled: false }).service.getJobState("job-1")).toBeNull();
  });

  it("deletes only lots that exist on ATG", async () => {
    expect(await setup({}).service.enqueueLotDelete(LOT_ID)).toMatchObject({
      ok: false,
      error: { status: 404, code: "lot_not_linked" },
    });
    const { service, queue } = setup({ atgLotId: "atg-l1" });
    expect(await service.enqueueLotDelete(LOT_ID)).toEqual({
      ok: true,
      jobId: `atg.delete-lot__${LOT_ID}`,
    });
    expect(queue.add).toHaveBeenCalledWith("atg.delete-lot", { lotId: LOT_ID }, expect.anything());
  });

  describe("updateSaleSettings", () => {
    const live = {
      auctionType: "Live",
      distribution: "private_test",
      confirmPublic: false,
    } as const;
    const timed = {
      auctionType: "Timed",
      distribution: "private_test",
      confirmPublic: false,
    } as const;
    // A sale saved as Live before Live was switched off.
    const legacyLive = (overrides: Partial<AtgSaleSyncView> = {}) =>
      view({ settings: { auctionType: "Live", distribution: "private_test" }, ...overrides });
    const publicTimed = {
      auctionType: "Timed",
      distribution: "public_marketplace",
      confirmPublic: true,
    } as const;

    it("saves, audits, and does not push a sale ATG doesn't have yet", async () => {
      const { service, writer, audit, queue } = setup({ sale: legacyLive() });

      expect(await service.updateSaleSettings(SALE_ID, timed, "staff-1")).toEqual({
        ok: true,
        settings: { auctionType: "Timed", distribution: "private_test" },
        pushJobId: null,
      });
      expect(writer.saveSettings).toHaveBeenCalledWith(
        SALE_ID,
        { auctionType: "Timed", distribution: "private_test" },
        "staff-1",
        NOW,
      );
      expect(audit.info).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "atg_sale_settings_updated",
          actorUserId: "staff-1",
          from: { auctionType: "Live", distribution: "private_test" },
          to: { auctionType: "Timed", distribution: "private_test" },
        }),
        "atg_admin_mutation",
      );
      expect(queue.add).not.toHaveBeenCalled();
    });

    it("refuses moving a sale to Live with a 422, saving and auditing nothing", async () => {
      const { service, writer, audit } = setup({});
      expect(await service.updateSaleSettings(SALE_ID, live, "staff-1")).toEqual({
        ok: false,
        error: {
          status: 422,
          code: "atg_auction_type_unavailable",
          message: ATG_LIVE_UNAVAILABLE_MESSAGE,
        },
      });
      expect(writer.saveSettings).not.toHaveBeenCalled();
      expect(audit.info).not.toHaveBeenCalled();
    });

    it("still lets a sale already saved as Live change its distribution", async () => {
      const { service, writer } = setup({ sale: legacyLive() });
      const keepLive = {
        ...live,
        distribution: "public_marketplace",
        confirmPublic: true,
      } as const;
      expect(await service.updateSaleSettings(SALE_ID, keepLive, "staff-1")).toMatchObject({
        ok: true,
      });
      expect(writer.saveSettings).toHaveBeenCalled();
    });

    it("saves while ATG sync is off, so sales can be prepared", async () => {
      const { service, writer } = setup({ enabled: false, sale: legacyLive() });
      expect(await service.updateSaleSettings(SALE_ID, timed, "staff-1")).toMatchObject({
        ok: true,
      });
      expect(writer.saveSettings).toHaveBeenCalled();
    });

    it("pushes a linked sale so ATG gets the new distribution", async () => {
      const { service, queue } = setup({ sale: view({ linked: true, atgAuctionId: "a" }) });

      const result = await service.updateSaleSettings(SALE_ID, publicTimed, "staff-1");

      expect(result).toMatchObject({ ok: true, pushJobId: `atg.push-sale__${SALE_ID}` });
      expect(queue.add).toHaveBeenCalledWith(
        "atg.push-sale",
        { saleId: SALE_ID },
        expect.anything(),
      );
    });

    it("still reports success when the follow-up push can't be queued", async () => {
      const { service } = setup({
        sale: view({ linked: true, atgAuctionId: "a" }),
        queueDown: true,
      });
      expect(await service.updateSaleSettings(SALE_ID, publicTimed, "staff-1")).toMatchObject({
        ok: true,
        pushJobId: null,
      });
    });

    it("requires explicit confirmation before going public", async () => {
      const { service, writer } = setup({});
      expect(
        await service.updateSaleSettings(SALE_ID, { ...publicTimed, confirmPublic: false }, "s"),
      ).toMatchObject({ ok: false, error: { status: 409, code: "public_confirmation_required" } });
      expect(writer.saveSettings).not.toHaveBeenCalled();
    });

    it("locks the auction type once ATG has the auction, and distribution once published", async () => {
      const linked = setup({
        sale: legacyLive({ linked: true, atgAuctionId: "a", remoteStatus: "created" }),
      });
      expect(await linked.service.updateSaleSettings(SALE_ID, timed, "s")).toMatchObject({
        ok: false,
        error: { code: "atg_settings_locked" },
      });

      const published = setup({
        sale: view({ linked: true, atgAuctionId: "a", remoteStatus: "published" }),
      });
      expect(await published.service.updateSaleSettings(SALE_ID, publicTimed, "s")).toMatchObject({
        ok: false,
        error: { code: "atg_settings_locked" },
      });
      expect(published.writer.saveSettings).not.toHaveBeenCalled();
    });

    it("reports a lost race with the worker as locked", async () => {
      const { service, audit } = setup({ saveSucceeds: false, sale: legacyLive() });
      expect(await service.updateSaleSettings(SALE_ID, timed, "s")).toMatchObject({
        ok: false,
        error: { status: 409, code: "atg_settings_locked" },
      });
      expect(audit.info).not.toHaveBeenCalled();
    });

    it("refuses sales selling on lax.bid, cancelled, closed on ATG, or missing", async () => {
      const cases: Array<[AtgSaleSyncView | null, string]> = [
        [view({ saleStatus: "scheduled", sellingPlatform: "lax" }), "sale_on_lax"],
        [view({ saleCancelled: true, sellingPlatform: "cancelled" }), "sale_cancelled"],
        [view({ linked: true, atgAuctionId: "a", remoteStatus: "closed" }), "atg_closed"],
        [null, "sale_not_found"],
      ];
      for (const [sale, code] of cases) {
        expect(await setup({ sale }).service.updateSaleSettings(SALE_ID, live, "s")).toMatchObject({
          ok: false,
          error: { code },
        });
      }
    });

    it("treats an unchanged submission as a no-op", async () => {
      const { service, writer } = setup({});
      expect(
        await service.updateSaleSettings(
          SALE_ID,
          { auctionType: "Timed", distribution: "private_test", confirmPublic: false },
          "s",
        ),
      ).toEqual({
        ok: true,
        settings: { auctionType: "Timed", distribution: "private_test" },
        pushJobId: null,
      });
      expect(writer.saveSettings).not.toHaveBeenCalled();
    });
  });

  describe("updateSaleLink", () => {
    const LINK = "https://wl.example/auctions/9846/laxc10004";

    it("saves a page on the White Label host, even after the auction is published", async () => {
      const { service, writer, audit } = setup({
        sale: view({ linked: true, remoteStatus: "published", sellingPlatform: "atg" }),
      });
      await expect(service.updateSaleLink(SALE_ID, LINK, "staff-1")).resolves.toEqual({
        ok: true,
        whiteLabelUrl: LINK,
      });
      expect(writer.saveWhiteLabelUrl).toHaveBeenCalledWith(SALE_ID, LINK, "staff-1", NOW);
      expect(audit.info).toHaveBeenCalledOnce();
    });

    it("refuses a link on another host, with the host in the message", async () => {
      const { service, writer } = setup({});
      const result = await service.updateSaleLink(SALE_ID, "https://evil.example/a/b", "staff-1");
      expect(result).toMatchObject({
        ok: false,
        error: { status: 422, code: "invalid_white_label_url" },
      });
      expect(result.ok ? "" : result.error.message).toContain("wl.example");
      expect(writer.saveWhiteLabelUrl).not.toHaveBeenCalled();
    });

    it("clears the link with null or blank text", async () => {
      const { service, writer } = setup({ sale: view({ whiteLabelUrl: LINK }) });
      await expect(service.updateSaleLink(SALE_ID, "  ", "staff-1")).resolves.toEqual({
        ok: true,
        whiteLabelUrl: null,
      });
      expect(writer.saveWhiteLabelUrl).toHaveBeenCalledWith(SALE_ID, null, "staff-1", NOW);
    });

    it("writes nothing when the link is unchanged", async () => {
      const { service, writer } = setup({ sale: view({ whiteLabelUrl: LINK }) });
      await service.updateSaleLink(SALE_ID, LINK, "staff-1");
      expect(writer.saveWhiteLabelUrl).not.toHaveBeenCalled();
    });

    it("refuses to set a link on a sale LAX runs or a cancelled one", async () => {
      for (const [sale, code] of [
        [view({ sellingPlatform: "lax" }), "sale_on_lax"],
        [view({ saleCancelled: true, sellingPlatform: "cancelled" }), "sale_cancelled"],
      ] as const) {
        const { service, writer } = setup({ sale });
        await expect(service.updateSaleLink(SALE_ID, LINK, "staff-1")).resolves.toMatchObject({
          ok: false,
          error: { status: 409, code },
        });
        expect(writer.saveWhiteLabelUrl).not.toHaveBeenCalled();
      }
    });

    it("clears a link on a sale LAX runs or a cancelled one", async () => {
      for (const sale of [
        view({ sellingPlatform: "lax", whiteLabelUrl: LINK }),
        view({ saleCancelled: true, sellingPlatform: "cancelled", whiteLabelUrl: LINK }),
      ]) {
        const { service, writer } = setup({ sale });
        await expect(service.updateSaleLink(SALE_ID, null, "staff-1")).resolves.toEqual({
          ok: true,
          whiteLabelUrl: null,
        });
        expect(writer.saveWhiteLabelUrl).toHaveBeenCalledWith(SALE_ID, null, "staff-1", NOW);
      }
    });

    it("returns 404 for an unknown sale", async () => {
      const { service } = setup({ sale: null });
      await expect(service.updateSaleLink(SALE_ID, LINK, "staff-1")).resolves.toMatchObject({
        ok: false,
        error: { status: 404 },
      });
    });
  });
});
