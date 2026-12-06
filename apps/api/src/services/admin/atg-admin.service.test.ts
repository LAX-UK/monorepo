import type {
  IAtgLinkReader,
  IAtgSaleLinkWriter,
  IAtgSaleSettingsWriter,
  IAtgSaleroomLinkWriter,
} from "@auction/persistence/interfaces";
import type { AtgSyncQueueProducer } from "@auction/queues";
import {
  ATG_LIVE_UNAVAILABLE_MESSAGE,
  type AtgSaleOwnershipSnapshot,
  type AtgSaleSyncView,
} from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { AtgAdminService, type AtgPollThrottle } from "./atg-admin.service.js";

const SALE_ID = "11111111-1111-4111-8111-111111111111";
const LOT_ID = "22222222-2222-4222-8222-222222222222";
const ACTOR = "staff-1";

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
    settings: { auctionType: "Timed", distribution: "private_test" },
    settingsUpdatedAt: null,
    whiteLabelUrl: null,
    saleroomUrl: null,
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
  throttle?: AtgPollThrottle;
}) {
  const reader: IAtgLinkReader = {
    getSaleView: vi.fn().mockResolvedValue(opts.sale === undefined ? view() : opts.sale),
    findAtgLotId: vi.fn().mockResolvedValue(opts.atgLotId ?? null),
    getSaleOwnership: vi.fn(),
    getSaleOwnerships: vi.fn(),
    getPolledSaleOwnerships: vi.fn().mockResolvedValue(new Map()),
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
  };
  const linkWriter: IAtgSaleLinkWriter = {
    saveWhiteLabelUrl: vi.fn().mockResolvedValue(undefined),
  };
  const saleroomWriter: IAtgSaleroomLinkWriter = {
    saveSaleroomUrl: vi.fn().mockResolvedValue(undefined),
  };
  const audit = { info: vi.fn() };
  const service = new AtgAdminService(
    reader,
    writer,
    linkWriter,
    saleroomWriter,
    opts.enabled === false ? null : queue,
    "https://wl.example",
    audit,
    () => NOW,
    opts.throttle ?? null,
  );
  return { service, queue, writer, linkWriter, saleroomWriter, audit, reader };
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

    const result = await service.enqueueSaleAction(SALE_ID, "push", ACTOR);

    expect(result).toEqual({ ok: true, jobId: `atg.push-sale__${SALE_ID}` });
    expect(queue.add).toHaveBeenCalledWith(
      "atg.push-sale",
      { saleId: SALE_ID },
      { jobId: `atg.push-sale__${SALE_ID}`, removeOnComplete: true, removeOnFail: true },
    );
  });

  it("queues a check of ATG for a linked sale, closed or not, and records who asked", async () => {
    const linked = view({ linked: true, atgAuctionId: "a", remoteStatus: "published" });
    const { service, queue, audit } = setup({ sale: linked });

    const result = await service.enqueueSaleAction(SALE_ID, "poll", ACTOR);

    expect(result).toEqual({ ok: true, jobId: `atg.poll-sale__${SALE_ID}` });
    expect(queue.add).toHaveBeenCalledWith(
      "atg.poll-sale",
      { saleId: SALE_ID },
      { jobId: `atg.poll-sale__${SALE_ID}`, removeOnComplete: true, removeOnFail: true },
    );
    expect(audit.info).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "atg_sale_poll_requested",
        saleId: SALE_ID,
        actorUserId: ACTOR,
      }),
      "atg_admin_mutation",
    );
    const recent = view({
      linked: true,
      atgAuctionId: "a",
      remoteStatus: "closed",
      closedAt: "2026-10-12T09:00:00.000Z",
    });
    expect(
      await setup({ sale: recent }).service.enqueueSaleAction(SALE_ID, "poll", ACTOR),
    ).toMatchObject({ ok: true });
    const old = view({
      linked: true,
      atgAuctionId: "a",
      remoteStatus: "closed",
      closedAt: "2026-09-01T09:00:00.000Z",
    });
    expect(
      await setup({ sale: old }).service.enqueueSaleAction(SALE_ID, "poll", ACTOR),
    ).toMatchObject({ ok: false, error: { status: 409, code: "atg_closed" } });
  });

  it("will not check a sale that was never sent to ATG", async () => {
    const { service, queue } = setup({});
    expect(await service.enqueueSaleAction(SALE_ID, "poll", ACTOR)).toMatchObject({
      ok: false,
      error: { status: 409, code: "not_linked" },
    });
    expect(queue.add).not.toHaveBeenCalled();
  });

  it("refuses a second check inside the cooldown without queueing or auditing it", async () => {
    const throttle: AtgPollThrottle = {
      tryAcquire: vi.fn().mockResolvedValue(false),
      release: vi.fn(),
    };
    const linked = view({ linked: true, atgAuctionId: "a", remoteStatus: "published" });
    const { service, queue, audit } = setup({ sale: linked, throttle });

    const result = await service.enqueueSaleAction(SALE_ID, "poll", ACTOR);

    expect(result).toMatchObject({ ok: false, error: { status: 429, code: "poll_throttled" } });
    expect(throttle.tryAcquire).toHaveBeenCalledWith(SALE_ID);
    expect(queue.add).not.toHaveBeenCalled();
    expect(audit.info).not.toHaveBeenCalled();
  });

  it("gives the cooldown back when the check could not be queued", async () => {
    const release = vi.fn().mockResolvedValue(undefined);
    const throttle: AtgPollThrottle = { tryAcquire: vi.fn().mockResolvedValue(true), release };
    const linked = view({ linked: true, atgAuctionId: "a", remoteStatus: "published" });
    const { service } = setup({ sale: linked, throttle, queueDown: true });
    expect(await service.enqueueSaleAction(SALE_ID, "poll", ACTOR)).toMatchObject({ ok: false });
    expect(release).toHaveBeenCalledWith(SALE_ID);
  });

  it("never throttles the other sync actions", async () => {
    const throttle: AtgPollThrottle = {
      tryAcquire: vi.fn().mockResolvedValue(false),
      release: vi.fn(),
    };
    const { service } = setup({ throttle });
    expect(await service.enqueueSaleAction(SALE_ID, "push", ACTOR)).toMatchObject({ ok: true });
    expect(throttle.tryAcquire).not.toHaveBeenCalled();
  });

  it("returns 503 without touching the queue when disabled", async () => {
    const { service, queue } = setup({ enabled: false });
    const result = await service.enqueueSaleAction(SALE_ID, "push", ACTOR);
    expect(result).toMatchObject({ ok: false, error: { status: 503, code: "atg_disabled" } });
    expect(queue.add).not.toHaveBeenCalled();
  });

  it("returns 404 for unknown sales and 409 when closing an unlinked sale", async () => {
    expect(
      await setup({ sale: null }).service.enqueueSaleAction(SALE_ID, "publish", ACTOR),
    ).toMatchObject({ ok: false, error: { status: 404 } });
    expect(await setup({}).service.enqueueSaleAction(SALE_ID, "close", ACTOR)).toMatchObject({
      ok: false,
      error: { status: 409, code: "not_linked" },
    });
    expect(
      await setup({ sale: view({ linked: true, atgAuctionId: "a" }) }).service.enqueueSaleAction(
        SALE_ID,
        "close",
        ACTOR,
      ),
    ).toMatchObject({ ok: true });
  });

  it("refuses to push or publish cancelled sales but still lets a linked one be closed", async () => {
    const cancelled = view({ saleCancelled: true, linked: true, atgAuctionId: "a" });
    for (const action of ["push", "publish"] as const) {
      expect(
        await setup({ sale: cancelled }).service.enqueueSaleAction(SALE_ID, action, ACTOR),
      ).toMatchObject({ ok: false, error: { status: 409, code: "sale_cancelled" } });
    }
    expect(
      await setup({ sale: cancelled }).service.enqueueSaleAction(SALE_ID, "close", ACTOR),
    ).toMatchObject({
      ok: true,
    });
  });

  it("refuses every action once the ATG auction is closed", async () => {
    const closed = view({ linked: true, atgAuctionId: "a", remoteStatus: "closed" });
    for (const action of ["push", "publish", "close"] as const) {
      const { service, queue } = setup({ sale: closed });
      expect(await service.enqueueSaleAction(SALE_ID, action, ACTOR)).toMatchObject({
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
      expect(await service.enqueueSaleAction(SALE_ID, action, ACTOR)).toMatchObject({
        ok: false,
        error: { status: 409, code: "sale_on_lax" },
      });
      expect(queue.add).not.toHaveBeenCalled();
    }
    expect(
      await setup({ sale: onLax }).service.enqueueSaleAction(SALE_ID, "close", ACTOR),
    ).toMatchObject({
      ok: true,
    });
  });

  it("returns 503 queue_unavailable when Redis rejects the job", async () => {
    expect(
      await setup({ queueDown: true }).service.enqueueSaleAction(SALE_ID, "push", ACTOR),
    ).toEqual({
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
    const SALE_PAGE = "https://wl.example/auctions/9846/laxc10004";

    it("saves a page on the White Label host as the signed-in staff member, in any state", async () => {
      const { service, linkWriter, audit } = setup({
        sale: view({ remoteStatus: "published", linked: true }),
      });

      expect(await service.updateSaleLink(SALE_ID, ` ${SALE_PAGE}#lots `, "staff-1")).toEqual({
        ok: true,
        whiteLabelUrl: SALE_PAGE,
      });
      expect(linkWriter.saveWhiteLabelUrl).toHaveBeenCalledWith(SALE_ID, SALE_PAGE, "staff-1", NOW);
      expect(audit.info).toHaveBeenCalledWith(
        expect.objectContaining({ action: "atg_sale_link_updated", to: SALE_PAGE }),
        "atg_admin_mutation",
      );
    });

    it("clears the link when the address is blank", async () => {
      const { service, linkWriter } = setup({ sale: view({ whiteLabelUrl: SALE_PAGE }) });
      expect(await service.updateSaleLink(SALE_ID, null, "staff-1")).toEqual({
        ok: true,
        whiteLabelUrl: null,
      });
      expect(linkWriter.saveWhiteLabelUrl).toHaveBeenCalledWith(SALE_ID, null, "staff-1", NOW);
    });

    it("writes nothing when the address is unchanged", async () => {
      const { service, linkWriter } = setup({ sale: view({ whiteLabelUrl: SALE_PAGE }) });
      await service.updateSaleLink(SALE_ID, SALE_PAGE, "staff-1");
      expect(linkWriter.saveWhiteLabelUrl).not.toHaveBeenCalled();
    });

    it("refuses a link for a sale bid on lax.bid or cancelled, but still clears one", async () => {
      const { service, linkWriter } = setup({ sale: view({ sellingPlatform: "lax" }) });
      expect(await service.updateSaleLink(SALE_ID, SALE_PAGE, "staff-1")).toMatchObject({
        ok: false,
        error: { status: 409, code: "sale_on_lax" },
      });
      const cancelled = setup({ sale: view({ saleCancelled: true }) });
      expect(await cancelled.service.updateSaleLink(SALE_ID, SALE_PAGE, "staff-1")).toMatchObject({
        ok: false,
        error: { status: 409, code: "sale_cancelled" },
      });
      expect(linkWriter.saveWhiteLabelUrl).not.toHaveBeenCalled();
      const clearing = setup({ sale: view({ sellingPlatform: "lax", whiteLabelUrl: SALE_PAGE }) });
      expect(await clearing.service.updateSaleLink(SALE_ID, null, "staff-1")).toEqual({
        ok: true,
        whiteLabelUrl: null,
      });
    });

    it("refuses another site, plain http and a missing sale", async () => {
      const { service, linkWriter } = setup({});
      expect(await service.updateSaleLink(SALE_ID, "https://evil.example/a", "staff-1")).toEqual({
        ok: false,
        error: {
          status: 422,
          code: "invalid_white_label_url",
          message: "Enter the sale's page address on wl.example (starting with https://).",
        },
      });
      expect(
        await service.updateSaleLink(SALE_ID, "http://wl.example/auctions/1", "staff-1"),
      ).toMatchObject({ ok: false, error: { code: "invalid_white_label_url", status: 422 } });
      expect(linkWriter.saveWhiteLabelUrl).not.toHaveBeenCalled();
      expect(
        await setup({ sale: null }).service.updateSaleLink(SALE_ID, SALE_PAGE, "staff-1"),
      ).toMatchObject({ ok: false, error: { status: 404 } });
    });
  });

  describe("updateSaleroomLink", () => {
    const URL_A = "https://www.the-saleroom.com/en-gb/auction-catalogues/lax/catalogue-1";

    it("saves and audits the link, in any ATG state, without pushing anything", async () => {
      const { service, saleroomWriter, audit, queue } = setup({
        sale: view({ linked: true, remoteStatus: "closed" }),
      });

      expect(await service.updateSaleroomLink(SALE_ID, URL_A, "staff-1")).toEqual({
        ok: true,
        saleroomUrl: URL_A,
      });
      expect(saleroomWriter.saveSaleroomUrl).toHaveBeenCalledWith(SALE_ID, URL_A, NOW);
      expect(audit.info).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "atg_saleroom_link_updated",
          actorUserId: "staff-1",
          from: null,
          to: URL_A,
        }),
        "atg_admin_mutation",
      );
      expect(queue.add).not.toHaveBeenCalled();
    });

    it("clears the link with null", async () => {
      const { service, saleroomWriter } = setup({ sale: view({ saleroomUrl: URL_A }) });
      expect(await service.updateSaleroomLink(SALE_ID, null, "staff-1")).toEqual({
        ok: true,
        saleroomUrl: null,
      });
      expect(saleroomWriter.saveSaleroomUrl).toHaveBeenCalledWith(SALE_ID, null, NOW);
    });

    it("writes and audits nothing when the link did not change", async () => {
      const { service, saleroomWriter, audit } = setup({ sale: view({ saleroomUrl: URL_A }) });
      await service.updateSaleroomLink(SALE_ID, URL_A, "staff-1");
      expect(saleroomWriter.saveSaleroomUrl).not.toHaveBeenCalled();
      expect(audit.info).not.toHaveBeenCalled();
    });

    it("404s for an unknown sale", async () => {
      const { service, saleroomWriter } = setup({ sale: null });
      expect(await service.updateSaleroomLink(SALE_ID, URL_A, "staff-1")).toMatchObject({
        ok: false,
        error: { status: 404, code: "sale_not_found" },
      });
      expect(saleroomWriter.saveSaleroomUrl).not.toHaveBeenCalled();
    });
  });
});

describe("getAttention", () => {
  const ownership = (over: Partial<AtgSaleOwnershipSnapshot> = {}): AtgSaleOwnershipSnapshot => ({
    saleStatus: "draft",
    atgRemoteStatus: "published",
    atgLinked: true,
    atgSoldLotCount: 0,
    sellingPlatform: "atg",
    atgDistribution: "public_marketplace",
    atgLotCount: 10,
    atgEndedLotCount: 0,
    atgWhiteLabelUrl: null,
    atgSaleroomUrl: null,
    atgPublishedAt: "2026-10-13T09:00:00.000Z",
    atgLastPolledAt: "2026-10-14T08:59:00.000Z",
    saleStartTime: "2026-10-13T09:00:00.000Z",
    saleEndTime: "2026-10-15T09:00:00.000Z",
    ...over,
  });

  it("counts the polled sales by what they wait for, from the one staff rule", async () => {
    const { service, reader } = setup({});
    vi.mocked(reader.getPolledSaleOwnerships).mockResolvedValue(
      new Map([
        ["a", ownership({ saleEndTime: "2026-10-14T08:00:00.000Z", atgEndedLotCount: 10 })],
        ["b", ownership({ atgRemotePublished: false })],
        ["c", ownership({ atgLastPolledAt: "2026-10-14T07:00:00.000Z" })],
        ["d", ownership({ atgLotCount: 0 })],
        ["e", ownership()],
      ]),
    );

    const attention = await service.getAttention();

    expect(attention.ready_to_close).toEqual({ count: 1, saleIds: ["a"] });
    expect(attention.changed_on_atg).toEqual({ count: 1, saleIds: ["b"] });
    expect(attention.not_confirmed).toEqual({ count: 1, saleIds: ["c"] });
    expect(attention.no_lots_sent).toEqual({ count: 1, saleIds: ["d"] });
    expect(reader.getPolledSaleOwnerships).toHaveBeenCalledWith(
      new Date("2026-10-07T09:00:00.000Z"),
    );
  });

  it("does not judge freshness where ATG sync is off", async () => {
    const { service, reader } = setup({ enabled: false });
    vi.mocked(reader.getPolledSaleOwnerships).mockResolvedValue(
      new Map([["c", ownership({ atgLastPolledAt: "2026-10-14T07:00:00.000Z" })]]),
    );
    expect((await service.getAttention()).not_confirmed.count).toBe(0);
  });
});
