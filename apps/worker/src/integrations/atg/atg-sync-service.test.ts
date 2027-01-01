import { ATG_NOT_SOLD_LOT_STATUS_CODE, ATG_SOLD_LOT_STATUS_CODE } from "@auction/types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  testAtgConfig,
  testLot,
  testRemoteAuction,
  testSale,
} from "./__fixtures__/atg-snapshots.js";
import {
  FakeAtgGateway,
  FakeAtgImagePreparer,
  InMemoryAtgSyncStore,
} from "./__fixtures__/fakes.js";
import { FEE_MISMATCH_PREFIX } from "./atg-fee-check.js";
import {
  AtgGatewayError,
  type AtgRemoteAuction,
  type AtgRemoteAuctionFees,
  type AtgRemoteLot,
} from "./atg-gateway.js";
import {
  AWAITING_ATG_APPROVAL_MESSAGE,
  AtgPartialSyncError,
  AtgSyncPreconditionError,
  AtgSyncService,
} from "./atg-sync-service.js";
import type { AtgSyncConfig } from "./atg-types.js";

const NOW = new Date("2026-10-13T12:00:00Z");

function transient(op: string) {
  return new AtgGatewayError(`ATG ${op} failed with HTTP 503: busy`, true, 503, op);
}

function rejected(op: string) {
  return new AtgGatewayError(`ATG ${op} failed with HTTP 400: invalid`, false, 400, op);
}

function remoteLot(atgLotId: string): AtgRemoteLot {
  return {
    atgLotId,
    lotNumber: null,
    status: 1,
    sold: false,
    hammerPrice: null,
    currentMaxBid: null,
    numberOfBids: 0,
    winningBidderId: null,
    endTimeUtc: null,
  };
}

describe("AtgSyncService", () => {
  let gateway: FakeAtgGateway;
  let store: InMemoryAtgSyncStore;
  let images: FakeAtgImagePreparer;
  let service: AtgSyncService;

  function build(config: Partial<AtgSyncConfig> = {}) {
    service = new AtgSyncService({
      gateway,
      store,
      imagePreparer: images,
      config: { ...testAtgConfig, ...config },
      now: () => NOW,
    });
  }

  beforeEach(() => {
    gateway = new FakeAtgGateway();
    store = new InMemoryAtgSyncStore();
    images = new FakeAtgImagePreparer();
    store.sales.set(
      "sale-1",
      testSale({
        lots: [
          testLot({ id: "lot-1", lotNumber: 1, images: ["a.jpg", "b.jpg"] }),
          testLot({ id: "lot-2", lotNumber: 2, images: [] }),
        ],
      }),
    );
    build();
  });

  describe("pushSale", () => {
    it("creates the auction, lots and images on first push and records links", async () => {
      const summary = await service.pushSale("sale-1");

      expect(summary).toEqual({ created: 2, updated: 0, unchanged: 0, deleted: 0, failed: 0 });
      expect(gateway.ops()).toEqual([
        "createAuction",
        "getAuction",
        "createLot",
        "addLotImageUrl",
        "addLotImageUrl",
        "createLot",
      ]);
      expect(gateway.calls[2]?.arg).toMatchObject({
        AuctionId: "atg-auction-1",
        LotNumber: "1",
      });
      expect(gateway.calls[4]?.arg).toEqual({
        LotId: "atg-lot-1",
        ImageName: "1-1.jpg",
        Url: "https://media.example/b.jpg",
      });
      expect(store.auctionLinks.get("sale-1")).toMatchObject({
        atgAuctionId: "atg-auction-1",
        atgAuctionReference: "sale-1",
        remoteStatus: "created",
        lastSyncedAt: NOW,
        lastError: null,
      });
      expect(store.lotLinks.get("lot-1")).toMatchObject({
        atgLotId: "atg-lot-1",
        imageNames: ["1.jpg", "1-1.jpg"],
        lastError: null,
      });
    });

    it("makes no ATG writes when nothing changed", async () => {
      await service.pushSale("sale-1");
      gateway.calls.length = 0;

      const summary = await service.pushSale("sale-1");

      expect(summary).toEqual({ created: 0, updated: 0, unchanged: 2, deleted: 0, failed: 0 });
      expect(gateway.ops()).toEqual([]);
    });

    it("updates only the auction and lots whose payload changed", async () => {
      await service.pushSale("sale-1");
      gateway.calls.length = 0;
      const sale = store.sales.get("sale-1");
      if (!sale) throw new Error("missing sale");
      store.sales.set("sale-1", {
        ...sale,
        title: "Renamed sale",
        lots: [{ ...(sale.lots[0] ?? testLot()), title: "New title" }, ...sale.lots.slice(1)],
      });

      const summary = await service.pushSale("sale-1");

      expect(summary).toMatchObject({ updated: 1, unchanged: 1 });
      expect(gateway.ops()).toEqual(["updateAuction", "getAuction", "updateLot"]);
      expect(gateway.calls[0]?.arg).toMatchObject({
        AuctionId: "atg-auction-1",
        Title: "Renamed sale",
      });
      expect(gateway.calls[2]?.arg).toMatchObject({ LotId: "atg-lot-1", Title: "New title" });
      expect(gateway.calls[2]?.arg).not.toHaveProperty("Status");
    });

    it("never re-sends images once ATG has some, but sends them when a lot had none", async () => {
      await service.pushSale("sale-1");
      gateway.calls.length = 0;
      const sale = store.sales.get("sale-1");
      if (!sale) throw new Error("missing sale");
      store.sales.set("sale-1", {
        ...sale,
        lots: sale.lots.map((l) => ({ ...l, images: ["new.jpg"] })),
      });

      await service.pushSale("sale-1");

      expect(gateway.calls).toEqual([
        {
          op: "addLotImageUrl",
          arg: { LotId: "atg-lot-2", ImageName: "1.jpg", Url: "https://media.example/new.jpg" },
        },
      ]);
    });

    it("deletes ATG lots for lots removed from the sale", async () => {
      await service.pushSale("sale-1");
      gateway.calls.length = 0;
      const sale = store.sales.get("sale-1");
      if (!sale) throw new Error("missing sale");
      store.sales.set("sale-1", { ...sale, lots: sale.lots.slice(0, 1) });

      const summary = await service.pushSale("sale-1");

      expect(summary).toMatchObject({ deleted: 1, unchanged: 1 });
      expect(gateway.calls).toEqual([{ op: "deleteLot", arg: "atg-lot-2" }]);
      expect(store.lotLinks.has("lot-2")).toBe(false);
    });

    it("keeps going after a rejected lot and reports which lot failed", async () => {
      store.sales.set(
        "sale-1",
        testSale({
          lots: [
            testLot({ id: "lot-1", lotNumber: null, title: "No number" }),
            testLot({ id: "lot-2", lotNumber: 2, images: [] }),
          ],
        }),
      );

      const summary = await service.pushSale("sale-1");

      expect(summary).toMatchObject({ created: 1, failed: 1 });
      expect(store.lotLinks.has("lot-1")).toBe(false);
      expect(store.auctionLinks.get("sale-1")?.lastError).toBe(
        'Lot "No number": Lot number is required before the lot can be sent to ATG',
      );
      expect(store.auctionLinks.get("sale-1")?.lastSyncedAt).toEqual(NOW);
    });

    it("records a permanent ATG rejection on the lot link without failing the job", async () => {
      await service.pushSale("sale-1");
      const sale = store.sales.get("sale-1");
      if (!sale) throw new Error("missing sale");
      store.sales.set("sale-1", {
        ...sale,
        lots: [{ ...(sale.lots[0] ?? testLot()), title: "Changed" }, ...sale.lots.slice(1)],
      });
      gateway.failNext("updateLot", rejected("updateLot"));

      const summary = await service.pushSale("sale-1");

      expect(summary.failed).toBe(1);
      expect(store.lotLinks.get("lot-1")?.lastError).toBe(
        "ATG updateLot failed with HTTP 400: invalid",
      );
    });

    it("throws a retryable partial error on transient lot failures and retries cleanly", async () => {
      gateway.failNext("createLot", transient("createLot"));

      await expect(service.pushSale("sale-1")).rejects.toBeInstanceOf(AtgPartialSyncError);
      expect(store.auctionLinks.get("sale-1")?.lastSyncedAt).toBeNull();

      gateway.calls.length = 0;
      const summary = await service.pushSale("sale-1");

      expect(gateway.ops()).toEqual(["getLots", "createLot", "addLotImageUrl", "addLotImageUrl"]);
      expect(summary).toMatchObject({ created: 1, unchanged: 1, failed: 0 });
    });

    it("adopts an ATG lot whose create response was lost instead of creating a duplicate", async () => {
      gateway.failNext("createLot", transient("createLot"));
      await expect(service.pushSale("sale-1")).rejects.toBeInstanceOf(AtgPartialSyncError);
      gateway.remoteLots = [
        { ...remoteLot("atg-lot-2"), lotNumber: "2" },
        { ...remoteLot("atg-lot-orphan"), lotNumber: "1" },
      ];
      gateway.calls.length = 0;

      const summary = await service.pushSale("sale-1");

      expect(gateway.ops()).toEqual(["getLots", "updateLot", "addLotImageUrl", "addLotImageUrl"]);
      expect(gateway.calls[1]?.arg).toMatchObject({ LotId: "atg-lot-orphan", LotNumber: "1" });
      expect(store.lotLinks.get("lot-1")).toMatchObject({
        atgLotId: "atg-lot-orphan",
        imageNames: ["1.jpg", "1-1.jpg"],
      });
      expect(summary).toMatchObject({ updated: 1, unchanged: 1, failed: 0 });
    });

    it("removes the old ATG copy of a lot moved here from another pushed sale", async () => {
      await store.insertLotLink({
        lotId: "lot-2",
        saleId: "sale-old",
        atgLotId: "atg-old",
        payloadHash: "x",
        lockedFieldsHash: "x",
      });

      const summary = await service.pushSale("sale-1");

      expect(gateway.calls.slice(0, 3)).toEqual([
        expect.objectContaining({ op: "createAuction" }),
        expect.objectContaining({ op: "getAuction" }),
        { op: "deleteLot", arg: "atg-old" },
      ]);
      expect(store.lotLinks.get("lot-2")).toMatchObject({ saleId: "sale-1" });
      expect(summary).toMatchObject({ created: 2, failed: 0 });
    });

    it("skips a moved lot when its old ATG copy cannot be removed", async () => {
      await store.insertLotLink({
        lotId: "lot-2",
        saleId: "sale-old",
        atgLotId: "atg-old",
        payloadHash: "x",
        lockedFieldsHash: "x",
      });
      gateway.failNext("deleteLot", rejected("deleteLot"));

      const summary = await service.pushSale("sale-1");

      expect(summary).toMatchObject({ created: 1, failed: 1 });
      expect(store.lotLinks.get("lot-2")).toMatchObject({
        saleId: "sale-old",
        lastError: "ATG deleteLot failed with HTTP 400: invalid",
      });
      expect(store.auctionLinks.get("sale-1")?.lastError).toBe(
        "Moved lot atg-old: ATG deleteLot failed with HTTP 400: invalid",
      );
    });

    it("records image progress so a failed image upload resumes without duplicates", async () => {
      gateway.failNext("addLotImageUrl", transient("addLotImageUrl"), 1);

      await expect(service.pushSale("sale-1")).rejects.toBeInstanceOf(AtgPartialSyncError);
      expect(store.lotLinks.get("lot-1")?.imageNames).toEqual(["1.jpg"]);

      gateway.calls.length = 0;
      await service.pushSale("sale-1");

      expect(gateway.calls).toEqual([
        {
          op: "addLotImageUrl",
          arg: { LotId: "atg-lot-1", ImageName: "1-1.jpg", Url: "https://media.example/b.jpg" },
        },
      ]);
      expect(store.lotLinks.get("lot-1")?.imageNames).toEqual(["1.jpg", "1-1.jpg"]);
    });

    it("appends images added in LAX after the first push", async () => {
      await service.pushSale("sale-1");
      gateway.calls.length = 0;
      const sale = store.sales.get("sale-1");
      if (!sale) throw new Error("missing sale");
      store.sales.set("sale-1", {
        ...sale,
        lots: [
          { ...(sale.lots[0] ?? testLot()), images: ["a.jpg", "b.jpg", "c.jpg"] },
          ...sale.lots.slice(1),
        ],
      });

      await service.pushSale("sale-1");

      expect(gateway.calls).toEqual([
        {
          op: "addLotImageUrl",
          arg: { LotId: "atg-lot-1", ImageName: "1-2.jpg", Url: "https://media.example/c.jpg" },
        },
      ]);
    });

    it("refuses a lot with an image ATG can't take before writing anything for it", async () => {
      images.problems.set(
        "https://media.example/b.jpg",
        "must be a JPG, PNG or WebP (is image/gif)",
      );

      const summary = await service.pushSale("sale-1");

      expect(summary).toMatchObject({ created: 1, failed: 1 });
      expect(gateway.ops().filter((op) => op === "createLot")).toHaveLength(1);
      expect(store.lotLinks.has("lot-1")).toBe(false);
      expect(store.auctionLinks.get("sale-1")?.lastError).toBe(
        "Lot 1: ATG can't take this lot's images: image 2 must be a JPG, PNG or WebP (is image/gif)",
      );
    });

    it("checks only images that are not on ATG yet", async () => {
      await service.pushSale("sale-1");
      images.prepared.length = 0;

      await service.pushSale("sale-1");

      expect(images.prepared).toEqual([]);
    });

    describe("after bidding starts", () => {
      async function editLot1(edit: Partial<ReturnType<typeof testLot>>) {
        const sale = store.sales.get("sale-1");
        const lot = sale?.lots[0];
        if (!sale || !lot) throw new Error("fixture missing");
        store.sales.set("sale-1", { ...sale, lots: [{ ...lot, ...edit }, ...sale.lots.slice(1)] });
      }

      beforeEach(async () => {
        await service.publishSale("sale-1");
        await store.applyRemoteLots(
          "sale-1",
          [{ ...remoteLot("atg-lot-1"), numberOfBids: 2 }],
          NOW,
        );
        gateway.calls.length = 0;
      });

      it("refuses edits to fields ATG locks, without calling ATG", async () => {
        await editLot1({ reservePrice: "900.00" });

        const summary = await service.pushSale("sale-1");

        expect(summary).toMatchObject({ failed: 1, unchanged: 1 });
        expect(gateway.ops()).not.toContain("updateLot");
        expect(store.lotLinks.get("lot-1")?.lastError).toMatch(/has bids on ATG/);
      });

      it("still sends edits ATG allows, re-sending locked fields unchanged", async () => {
        await editLot1({ endTime: new Date("2026-11-01T19:00:00Z") });

        const summary = await service.pushSale("sale-1");

        expect(summary).toMatchObject({ updated: 1, failed: 0 });
        expect(gateway.calls.find((c) => c.op === "updateLot")?.arg).toMatchObject({
          LotId: "atg-lot-1",
          Reserve: 800,
          EndTimeUtc: "2026-11-01T19:00:00.000Z",
        });
      });
    });

    it("stores the error and rethrows when the auction itself cannot be created", async () => {
      gateway.failNext("createAuction", rejected("createAuction"));

      await expect(service.pushSale("sale-1")).rejects.toMatchObject({ retryable: false });
      expect(store.auctionLinks.get("sale-1")).toMatchObject({
        atgAuctionId: null,
        lastError: "ATG createAuction failed with HTTP 400: invalid",
      });
    });

    it("does not auto-retry a create ATG may have processed, to avoid duplicate auctions", async () => {
      gateway.failNext("createAuction", transient("createAuction"));

      const err = await service.pushSale("sale-1").catch((e: unknown) => e);

      expect(err).toBeInstanceOf(AtgSyncPreconditionError);
      expect(store.auctionLinks.get("sale-1")?.lastError).toBe(
        'ATG did not confirm the new auction (ATG createAuction failed with HTTP 503: busy). ATG has no auction for this sale from the last day. Check the ATG admin for "Autumn Contemporary" before pushing again, to avoid a duplicate.',
      );
    });

    describe("a create whose reply was lost", () => {
      const lost = (id = "sale-1") =>
        testRemoteAuction({ atgAuctionId: "atg-found", clientsAuctionId: id });

      it("adopts the auction ATG made and carries on with its lots", async () => {
        gateway.failNext("createAuction", transient("createAuction"));
        gateway.clientAuctions = [{ ...lost("other-sale"), atgAuctionId: "atg-other" }, lost()];

        const summary = await service.pushSale("sale-1");

        expect(summary).toMatchObject({ created: 2, failed: 0 });
        expect(gateway.calls.find((c) => c.op === "findAuctionsByClientId")?.arg).toEqual({
          clientId: "client-1",
          fromDate: new Date(NOW.getTime() - 24 * 60 * 60 * 1000),
        });
        expect(store.auctionLinks.get("sale-1")).toMatchObject({
          atgAuctionId: "atg-found",
          atgAuctionReference: "sale-1",
          remoteStatus: "created",
          lastError: null,
        });
        expect(gateway.calls.find((c) => c.op === "createLot")?.arg).toMatchObject({
          AuctionId: "atg-found",
        });
      });

      it("says so when the lookup itself fails", async () => {
        gateway.failNext("createAuction", transient("createAuction"));
        gateway.failNext("findAuctionsByClientId", transient("findAuctionsByClientId"));

        await expect(service.pushSale("sale-1")).rejects.toBeInstanceOf(AtgSyncPreconditionError);
        expect(store.auctionLinks.get("sale-1")?.lastError).toContain(
          "Looking for it on ATG also failed (ATG findAuctionsByClientId failed with HTTP 503: busy)",
        );
      });

      it("keeps the plain error and skips the lookup without a client id", async () => {
        build({ clientId: null });
        gateway.failNext("createAuction", transient("createAuction"));

        await expect(service.pushSale("sale-1")).rejects.toBeInstanceOf(AtgSyncPreconditionError);
        expect(gateway.ops()).not.toContain("findAuctionsByClientId");
        expect(store.auctionLinks.get("sale-1")?.lastError).toBe(
          'ATG did not confirm the new auction (ATG createAuction failed with HTTP 503: busy). Check the ATG admin for "Autumn Contemporary" before pushing again, to avoid a duplicate.',
        );
      });

      it("adopts the earlier auction on a later push instead of creating a duplicate", async () => {
        gateway.failNext("createAuction", transient("createAuction"));
        gateway.failNext("findAuctionsByClientId", transient("findAuctionsByClientId"));
        await service.pushSale("sale-1").catch(() => undefined);
        gateway.clientAuctions = [lost()];
        gateway.calls.length = 0;

        await service.pushSale("sale-1");

        expect(gateway.ops()).not.toContain("createAuction");
        expect(gateway.calls.find((c) => c.op === "findAuctionsByClientId")?.arg).toEqual({
          clientId: "client-1",
          fromDate: new Date(NOW.getTime() - 30 * 24 * 60 * 60 * 1000),
        });
        expect(gateway.ops()).toContain("updateAuction");
        expect(store.auctionLinks.get("sale-1")).toMatchObject({
          atgAuctionId: "atg-found",
          lastError: null,
        });
      });

      it("stops a later push when the earlier attempt can't be checked", async () => {
        gateway.failNext("createAuction", transient("createAuction"));
        gateway.failNext("findAuctionsByClientId", transient("findAuctionsByClientId"));
        await service.pushSale("sale-1").catch(() => undefined);
        gateway.failNext("findAuctionsByClientId", transient("findAuctionsByClientId"));
        gateway.calls.length = 0;

        await expect(service.pushSale("sale-1")).rejects.toBeInstanceOf(AtgSyncPreconditionError);
        expect(gateway.ops()).not.toContain("createAuction");
      });
    });

    it("refuses cancelled sales and stops the tick from re-pushing them", async () => {
      await service.pushSale("sale-1");
      const sale = store.sales.get("sale-1");
      if (!sale) throw new Error("missing sale");
      store.sales.set("sale-1", { ...sale, cancelled: true });
      gateway.calls.length = 0;

      await expect(service.pushSale("sale-1")).rejects.toBeInstanceOf(AtgSyncPreconditionError);
      expect(gateway.ops()).toEqual([]);
      expect(store.auctionLinks.get("sale-1")).toMatchObject({
        lastSyncedAt: NOW,
        lastError: "Sale is cancelled in lax, so it is no longer pushed. Close it on ATG.",
      });
    });

    it("keeps a fee mismatch when the sale is cancelled", async () => {
      await service.pushSale("sale-1");
      const feeMismatch = `${FEE_MISMATCH_PREFIX}buyer's premium 25 vs 20.`;
      await store.saveAuctionLink("sale-1", { lastError: feeMismatch });
      const sale = store.sales.get("sale-1");
      if (!sale) throw new Error("missing sale");
      store.sales.set("sale-1", { ...sale, cancelled: true });

      await expect(service.pushSale("sale-1")).rejects.toBeInstanceOf(AtgSyncPreconditionError);

      expect(store.auctionLinks.get("sale-1")?.lastError).toBe(
        `${feeMismatch} Sale is cancelled in lax, so it is no longer pushed. Close it on ATG.`,
      );
    });

    it("refuses to touch closed auctions or missing sales", async () => {
      await expect(service.pushSale("missing")).rejects.toBeInstanceOf(AtgSyncPreconditionError);
      await store.saveAuctionLink("sale-1", { atgAuctionId: "a", remoteStatus: "closed" });
      await expect(service.pushSale("sale-1")).rejects.toBeInstanceOf(AtgSyncPreconditionError);
    });
  });

  describe("publish and close", () => {
    it("publishes once and never approves on ATG's behalf", async () => {
      await service.publishSale("sale-1");
      await service.publishSale("sale-1");

      expect(gateway.ops().filter((op) => op.endsWith("Auction"))).toEqual([
        "createAuction",
        "getAuction",
        "publishAuction",
      ]);
      expect(store.auctionLinks.get("sale-1")).toMatchObject({
        remoteStatus: "published",
        publishedAt: NOW,
      });
    });

    it("explains that ATG staff must approve when ATG rejects the publish", async () => {
      gateway.failNext("publishAuction", rejected("publishAuction"));

      await expect(service.publishSale("sale-1")).rejects.toMatchObject({ retryable: false });

      expect(store.auctionLinks.get("sale-1")).toMatchObject({
        remoteStatus: "created",
        lastError: `${AWAITING_ATG_APPROVAL_MESSAGE} (ATG publishAuction failed with HTTP 400: invalid)`,
      });
    });

    it("keeps transient publish failures as plain errors so the job retries", async () => {
      gateway.failNext("publishAuction", transient("publishAuction"));

      await expect(service.publishSale("sale-1")).rejects.toMatchObject({ retryable: true });
      expect(store.auctionLinks.get("sale-1")?.lastError).toBe(
        "ATG publishAuction failed with HTTP 503: busy",
      );
    });

    it("does not publish while any lot failed to sync", async () => {
      gateway.failNext("createLot", rejected("createLot"));

      await expect(service.publishSale("sale-1")).rejects.toBeInstanceOf(AtgSyncPreconditionError);

      expect(gateway.ops()).not.toContain("publishAuction");
      expect(store.auctionLinks.get("sale-1")).toMatchObject({
        remoteStatus: "created",
        lastError:
          "Not published: fix these lots first. Lot 1: ATG createLot failed with HTTP 400: invalid",
      });
    });

    it("closes and immediately polls results", async () => {
      await service.pushSale("sale-1");
      gateway.calls.length = 0;

      await service.closeSale("sale-1");

      expect(gateway.ops()).toEqual(["closeAuction", "getAuction", "getLots", "getSaleResults"]);
      expect(store.auctionLinks.get("sale-1")).toMatchObject({
        remoteStatus: "closed",
        closedAt: NOW,
      });
    });

    it("rejects publish/close for sales never pushed", async () => {
      await expect(service.closeSale("sale-1")).rejects.toBeInstanceOf(AtgSyncPreconditionError);
    });
  });

  describe("pollSale", () => {
    it("writes remote lot state and the results snapshot", async () => {
      await service.pushSale("sale-1");
      gateway.remoteLots = [
        {
          atgLotId: "atg-lot-1",
          lotNumber: "1",
          status: 2,
          sold: true,
          hammerPrice: 1500,
          currentMaxBid: 1500,
          numberOfBids: 7,
          winningBidderId: "bidder-1",
          endTimeUtc: null,
        },
      ];
      gateway.saleResults = [
        {
          atgLotId: "atg-lot-1",
          lotNumber: "1",
          lotStatus: "Sold",
          numberOfBids: 7,
          paddleNumber: "1042",
          hammerPrice: 1500,
          totalHammerPrice: 1500,
          endTimeUtc: null,
        },
      ];

      await service.pollSale("sale-1");

      expect(store.lotLinks.get("lot-1")).toMatchObject({ sold: true, hammerPrice: 1500 });
      expect(store.auctionLinks.get("sale-1")).toMatchObject({
        lastPolledAt: NOW,
        resultsSnapshot: gateway.saleResults,
      });
    });

    it("records poll failures on the auction link", async () => {
      await service.pushSale("sale-1");
      gateway.failNext("getLots", transient("getLots"));

      await expect(service.pollSale("sale-1")).rejects.toMatchObject({ retryable: true });
      expect(store.auctionLinks.get("sale-1")?.lastError).toBe(
        "Poll failed: ATG getLots failed with HTTP 503: busy",
      );
    });
  });

  describe("pollSale auction read", () => {
    const AUCTION = "atg-auction-1";
    const laxStart = new Date("2026-10-20T10:00:00Z");
    const laxEnd = new Date("2026-11-01T18:00:00Z");
    const timed = (startsAt: Date | null, endsAt: Date | null) => ({
      timedDates: { startsAt, endsAt },
      rawDates: JSON.stringify({ TimedStart: "x" }),
    });
    const remote = (patch: Partial<AtgRemoteAuction> = {}) =>
      testRemoteAuction({ isApproved: true, isPublished: true, statusCode: 3, ...patch });
    let reportedErrors: Array<[string, unknown]>;
    let reportedDates: Array<[string, string]>;

    beforeEach(async () => {
      reportedErrors = [];
      reportedDates = [];
      service = new AtgSyncService({
        gateway,
        store,
        imagePreparer: images,
        config: testAtgConfig,
        now: () => NOW,
        onTickError: (saleId, err) => reportedErrors.push([saleId, err]),
        onRemoteDates: (saleId, raw) => reportedDates.push([saleId, raw]),
      });
      await service.publishSale("sale-1");
      gateway.calls.length = 0;
    });

    it("stores a published auction as ATG reports it", async () => {
      gateway.remoteAuctions.set(AUCTION, remote(timed(laxStart, laxEnd)));

      await service.pollSale("sale-1");

      expect(store.auctionLinks.get("sale-1")).toMatchObject({
        remoteCheckedAt: NOW,
        remotePublished: true,
        remoteApproved: true,
        remoteStatusCode: 3,
        remoteMissingAt: null,
        remoteStartsAt: laxStart,
        remoteEndsAt: laxEnd,
        lastPolledAt: NOW,
      });
    });

    it("stores an auction ATG no longer shows as published, and its absent dates as null", async () => {
      gateway.remoteAuctions.set(AUCTION, remote({ isPublished: false }));

      await service.pollSale("sale-1");

      expect(store.auctionLinks.get("sale-1")).toMatchObject({
        remoteCheckedAt: NOW,
        remotePublished: false,
        remoteApproved: true,
        remoteStartsAt: null,
        remoteEndsAt: null,
      });
      expect(store.auctionLinks.get("sale-1")?.remoteStatus).toBe("published");
    });

    describe("the dates it stores", () => {
      it("takes the live dates for a live auction and the timed dates for a timed one", async () => {
        const both = remote({
          timedDates: { startsAt: laxStart, endsAt: laxEnd },
          liveDates: { startsAt: new Date("2026-10-21T10:00:00Z"), endsAt: null },
          rawDates: "{}",
        });
        gateway.remoteAuctions.set(AUCTION, both);
        await service.pollSale("sale-1");
        expect(store.auctionLinks.get("sale-1")).toMatchObject({ remoteStartsAt: laxStart });

        const sale = store.sales.get("sale-1");
        if (!sale) throw new Error("sale missing");
        store.sales.set("sale-1", {
          ...sale,
          atgSettings: { ...sale.atgSettings, auctionType: "Live" },
        });
        await service.pollSale("sale-1");
        expect(store.auctionLinks.get("sale-1")).toMatchObject({
          remoteStartsAt: new Date("2026-10-21T10:00:00Z"),
          remoteEndsAt: null,
        });
      });

      it("stores nothing when the sale is unknown, since the auction type is then unknown", async () => {
        gateway.remoteAuctions.set(AUCTION, remote(timed(laxStart, laxEnd)));
        store.sales.delete("sale-1");

        await service.pollSale("sale-1");

        expect(store.auctionLinks.get("sale-1")).toMatchObject({
          remoteStartsAt: null,
          remoteEndsAt: null,
        });
      });

      it("logs the raw date fields once per change, not every poll", async () => {
        gateway.remoteAuctions.set(AUCTION, remote({ rawDates: '{"TimedStart":"a"}' }));
        await service.pollSale("sale-1");
        await service.pollSale("sale-1");
        gateway.remoteAuctions.set(AUCTION, remote({ rawDates: '{"TimedStart":"b"}' }));
        await service.pollSale("sale-1");

        expect(reportedDates).toEqual([
          ["sale-1", '{"TimedStart":"a"}'],
          ["sale-1", '{"TimedStart":"b"}'],
        ]);
      });
    });

    describe("an auction ATG does not know", () => {
      beforeEach(() => {
        gateway.missingAuctions.add(AUCTION);
      });

      it("records when it was noticed and still reads and stores the lots and results", async () => {
        gateway.saleResults = [
          {
            atgLotId: "atg-lot-1",
            lotNumber: "1",
            lotStatus: "Sold",
            numberOfBids: 3,
            paddleNumber: "1042",
            hammerPrice: 900,
            totalHammerPrice: 900,
            endTimeUtc: null,
          },
        ];

        await expect(service.pollSale("sale-1")).resolves.toBeUndefined();

        expect(gateway.ops()).toEqual(["getAuction", "getLots", "getSaleResults"]);
        expect(store.auctionLinks.get("sale-1")).toMatchObject({
          remoteCheckedAt: NOW,
          remoteMissingAt: NOW,
          lastError: null,
          resultsSnapshot: gateway.saleResults,
        });
      });

      it("reports the first time only, keeps the first time noticed and clears it when ATG has the auction again", async () => {
        await service.pollSale("sale-1");
        expect(reportedErrors).toHaveLength(1);
        expect(reportedErrors[0]?.[0]).toBe("sale-1");

        const later = new Date(NOW.getTime() + 60_000);
        service = new AtgSyncService({
          gateway,
          store,
          imagePreparer: images,
          config: testAtgConfig,
          now: () => later,
          onTickError: (saleId, err) => reportedErrors.push([saleId, err]),
        });
        await service.pollSale("sale-1");
        expect(store.auctionLinks.get("sale-1")?.remoteMissingAt).toEqual(NOW);
        expect(reportedErrors).toHaveLength(1);

        gateway.missingAuctions.clear();
        gateway.remoteAuctions.set(AUCTION, remote());
        await service.pollSale("sale-1");
        expect(store.auctionLinks.get("sale-1")?.remoteMissingAt).toBeNull();
      });

      it("lets the lot reads' own errors surface as usual", async () => {
        gateway.failNext("getLots", transient("getLots"));

        await expect(service.pollSale("sale-1")).rejects.toBeDefined();

        expect(store.auctionLinks.get("sale-1")).toMatchObject({ remoteMissingAt: NOW });
        expect(store.auctionLinks.get("sale-1")?.lastError).toMatch(/^Poll failed:/);
      });
    });

    describe("when ATG's dates differ from LAX's", () => {
      const updates = () => gateway.ops().filter((op) => op === "updateAuction").length;

      it("never sends an update, however many ticks pass", async () => {
        gateway.remoteAuctions.set(
          AUCTION,
          remote(timed(new Date("2026-10-21T10:00:00Z"), new Date("2026-11-02T18:00:00Z"))),
        );
        const hash = store.auctionLinks.get("sale-1")?.payloadHash;

        for (let tick = 0; tick < 4; tick += 1) await service.tick();

        expect(updates()).toBe(0);
        expect(gateway.ops()).not.toContain("createAuction");
        expect(store.auctionLinks.get("sale-1")?.payloadHash).toBe(hash);
        expect(store.auctionLinks.get("sale-1")).toMatchObject({
          remoteStartsAt: new Date("2026-10-21T10:00:00Z"),
        });
      });

      it("sends nothing for a cancelled sale either", async () => {
        const sale = store.sales.get("sale-1");
        if (!sale) throw new Error("sale missing");
        store.sales.set("sale-1", { ...sale, cancelled: true });
        gateway.remoteAuctions.set(
          AUCTION,
          remote(timed(new Date("2026-10-21T10:00:00Z"), laxEnd)),
        );

        await service.tick();
        await service.tick();

        expect(updates()).toBe(0);
      });
    });

    it("writes nothing from the auction read when it fails, and still stores the lots", async () => {
      gateway.remoteLots = [{ ...remoteLot("atg-lot-1"), numberOfBids: 4 }];
      gateway.failNext("getAuction", transient("getAuction"));

      await expect(service.pollSale("sale-1")).rejects.toMatchObject({ retryable: true });

      const link = store.auctionLinks.get("sale-1");
      expect(link?.remoteCheckedAt).toBeUndefined();
      expect(link?.remotePublished).toBeUndefined();
      expect(link?.remoteMissingAt).toBeNull();
      expect(link?.lastError).toBe("Poll failed: ATG getAuction failed with HTTP 503: busy");
      expect(store.lotLinks.get("lot-1")).toMatchObject({ numberOfBids: 4 });
    });

    it("still stores the auction read when a lot read fails", async () => {
      gateway.remoteAuctions.set(AUCTION, remote({ isPublished: false }));
      gateway.failNext("getLots", transient("getLots"));

      await expect(service.pollSale("sale-1")).rejects.toBeDefined();

      expect(store.auctionLinks.get("sale-1")).toMatchObject({
        remoteCheckedAt: NOW,
        remotePublished: false,
        lastError: "Poll failed: ATG getLots failed with HTTP 503: busy",
      });
    });

    describe("closing an auction ATG answers not found for", () => {
      const notFound = () =>
        new AtgGatewayError(
          "ATG closeAuction failed with HTTP 404: gone",
          false,
          404,
          "closeAuction",
        );

      it("records the error on the first not-found answer", async () => {
        gateway.failNext("closeAuction", notFound());

        await expect(service.closeSale("sale-1")).rejects.toBeDefined();

        expect(store.auctionLinks.get("sale-1")?.remoteStatus).toBe("published");
        expect(store.auctionLinks.get("sale-1")?.lastError).toContain("404");
      });

      it("counts it as closed once an earlier poll found the auction missing", async () => {
        await store.saveAuctionLink("sale-1", {
          remoteMissingAt: new Date("2026-10-13T11:00:00Z"),
        });
        gateway.failNext("closeAuction", notFound());
        gateway.missingAuctions.add(AUCTION);

        await service.closeSale("sale-1");

        expect(store.auctionLinks.get("sale-1")).toMatchObject({
          remoteStatus: "closed",
          closedAt: NOW,
        });
      });

      it("still reports a close ATG refuses for any other reason", async () => {
        await store.saveAuctionLink("sale-1", {
          remoteMissingAt: new Date("2026-10-13T11:00:00Z"),
        });
        gateway.failNext("closeAuction", rejected("closeAuction"));

        await expect(service.closeSale("sale-1")).rejects.toBeDefined();

        expect(store.auctionLinks.get("sale-1")?.remoteStatus).toBe("published");
      });
    });
  });

  describe("tick", () => {
    it("re-pushes edited linked sales and polls published ones, isolating failures", async () => {
      await service.publishSale("sale-1");
      store.sales.set("sale-2", testSale({ id: "sale-2", lots: [] }));
      await service.publishSale("sale-2");
      store.changedSales = new Set(["sale-1", "sale-2"]);
      gateway.calls.length = 0;
      gateway.failNext("getLots", transient("getLots"));

      const result = await service.tick();

      expect(result).toEqual({ pushed: 2, polled: 1, failed: 1 });
      expect(gateway.ops()).toContain("getSaleResults");
    });

    it("asks for the listing to be recorded once its other steps have run, until it closes", async () => {
      await service.publishSale("sale-1");
      expect(store.listingChecks).toEqual([]);

      await service.tick();
      expect(store.listingChecks).toEqual(["sale-1"]);

      await store.saveAuctionLink("sale-1", { remoteStatus: "closed", closedAt: NOW });
      await service.tick();
      expect(store.listingChecks).toEqual(["sale-1"]);
    });

    it("skips untouched unpublished sales", async () => {
      await service.pushSale("sale-1");
      gateway.calls.length = 0;

      expect(await service.tick()).toEqual({ pushed: 0, polled: 0, failed: 0 });
      expect(gateway.ops()).toEqual(["getAuction"]);
    });

    describe("approval on ATG", () => {
      const remote = (patch: { isApproved?: boolean; isPublished?: boolean }) =>
        testRemoteAuction(patch);

      it("records when ATG staff approved a pushed auction, once", async () => {
        await service.pushSale("sale-1");
        gateway.remoteAuctions.set("atg-auction-1", remote({ isApproved: true }));

        await service.tick();
        expect(store.auctionLinks.get("sale-1")).toMatchObject({
          approvedAt: NOW,
          remoteStatus: "created",
        });

        const later = new Date(NOW.getTime() + 60_000);
        service = new AtgSyncService({
          gateway,
          store,
          imagePreparer: images,
          config: testAtgConfig,
          now: () => later,
        });
        await service.tick();
        expect(store.auctionLinks.get("sale-1")?.approvedAt).toEqual(NOW);
      });

      it("leaves an unapproved auction untouched", async () => {
        await service.pushSale("sale-1");
        gateway.remoteAuctions.set("atg-auction-1", remote({}));

        await service.tick();

        expect(store.auctionLinks.get("sale-1")).toMatchObject({
          approvedAt: null,
          remoteStatus: "created",
        });
      });

      it("marks the auction published when staff published it in Toolbox", async () => {
        await service.pushSale("sale-1");
        gateway.remoteAuctions.set(
          "atg-auction-1",
          remote({ isApproved: true, isPublished: true }),
        );

        await service.tick();

        expect(store.auctionLinks.get("sale-1")).toMatchObject({
          remoteStatus: "published",
          publishedAt: NOW,
          approvedAt: NOW,
        });
      });

      it("asks ATG about a published auction once a tick, for the poll and not for approval", async () => {
        await service.publishSale("sale-1");
        gateway.calls.length = 0;

        await service.tick();

        expect(gateway.ops()).toEqual(["getAuction", "getLots", "getSaleResults"]);
      });

      it("reports a failed lookup for that sale and carries on", async () => {
        await service.pushSale("sale-1");
        gateway.failNext("getAuction", transient("getAuction"));

        expect(await service.tick()).toMatchObject({ failed: 1 });
      });
    });

    it("re-pushes a sale whose last sync failed even without catalogue changes", async () => {
      await service.pushSale("sale-1");
      await store.saveAuctionLink("sale-1", { lastError: "ATG updateAuction failed" });
      gateway.calls.length = 0;

      expect(await service.tick()).toMatchObject({ pushed: 1, failed: 0 });
      expect(store.auctionLinks.get("sale-1")?.lastError).toBeNull();
    });

    it("leaves sales published on lax.bid alone", async () => {
      await service.pushSale("sale-1");
      const sale = store.sales.get("sale-1");
      if (!sale) throw new Error("fixture missing");
      store.sales.set("sale-1", { ...sale, saleStatus: "scheduled" });
      store.changedSales = new Set(["sale-1"]);
      gateway.calls.length = 0;

      expect(await service.tick()).toEqual({ pushed: 0, polled: 0, failed: 0 });
      expect(gateway.ops()).toEqual([]);
    });

    it("reports each failing sale and carries on", async () => {
      const errors: Array<[string, unknown]> = [];
      service = new AtgSyncService({
        gateway,
        store,
        imagePreparer: images,
        config: testAtgConfig,
        now: () => NOW,
        onTickError: (saleId, err) => errors.push([saleId, err]),
      });
      await service.publishSale("sale-1");
      gateway.failNext("getLots", transient("getLots"));

      expect(await service.tick()).toMatchObject({ failed: 1 });
      expect(errors).toEqual([["sale-1", expect.objectContaining({ retryable: true })]]);
    });
  });

  describe("tick resilience", () => {
    function withHooks() {
      const tickErrors: unknown[] = [];
      const feeMismatches: string[] = [];
      service = new AtgSyncService({
        gateway,
        store,
        imagePreparer: images,
        config: testAtgConfig,
        now: () => NOW,
        onTickError: (_saleId, err) => tickErrors.push(err),
        onFeeMismatch: (_saleId, message) => feeMismatches.push(message),
      });
      return { tickErrors, feeMismatches };
    }

    it("still polls a published auction when its push fails", async () => {
      const { tickErrors } = withHooks();
      await service.publishSale("sale-1");
      store.changedSales = new Set(["sale-1"]);
      gateway.failNext("updateAuction", rejected("updateAuction"));
      store.sales.set("sale-1", {
        ...(store.sales.get("sale-1") ?? testSale()),
        title: "Renamed after publish",
      });
      gateway.calls.length = 0;

      const result = await service.tick();

      expect(result).toEqual({ pushed: 0, polled: 1, failed: 1 });
      expect(gateway.ops()).toContain("getSaleResults");
      expect(tickErrors).toEqual([expect.objectContaining({ retryable: false })]);
    });

    it("still checks approval when the push of an unpublished sale fails", async () => {
      withHooks();
      await service.pushSale("sale-1");
      gateway.remoteAuctions.set(
        "atg-auction-1",
        testRemoteAuction({ isApproved: true, isPublished: true }),
      );
      store.changedSales = new Set(["sale-1"]);
      gateway.failNext("updateAuction", rejected("updateAuction"));
      store.sales.set("sale-1", {
        ...(store.sales.get("sale-1") ?? testSale()),
        title: "Renamed",
      });

      expect(await service.tick()).toEqual({ pushed: 0, polled: 0, failed: 1 });
      expect(store.auctionLinks.get("sale-1")?.remoteStatus).toBe("published");
    });

    it("counts a sale once even when push and poll both fail", async () => {
      withHooks();
      await service.publishSale("sale-1");
      store.changedSales = new Set(["sale-1"]);
      store.sales.set("sale-1", {
        ...(store.sales.get("sale-1") ?? testSale()),
        title: "Renamed",
      });
      gateway.failNext("updateAuction", rejected("updateAuction"));
      gateway.failNext("getLots", transient("getLots"));

      expect(await service.tick()).toEqual({ pushed: 0, polled: 0, failed: 1 });
    });

    describe("a mapping error staff can fix", () => {
      const liveWithoutSurcharge = (): Partial<AtgSyncConfig> => ({
        fees: { ...testAtgConfig.fees, internetSurchargeRate: { Timed: 3, Live: null } },
      });

      async function linkWithMappingError() {
        await service.pushSale("sale-1");
        const sale = store.sales.get("sale-1");
        if (!sale) throw new Error("missing sale");
        store.sales.set("sale-1", {
          ...sale,
          atgSettings: { ...sale.atgSettings, auctionType: "Live" },
        });
        store.changedSales = new Set(["sale-1"]);
        const tickErrors: unknown[] = [];
        service = new AtgSyncService({
          gateway,
          store,
          imagePreparer: images,
          config: { ...testAtgConfig, ...liveWithoutSurcharge() },
          now: () => NOW,
          onTickError: (_saleId, err) => tickErrors.push(err),
        });
        return tickErrors;
      }

      it("is reported to Sentry when it first appears, then stays quiet while it is unchanged", async () => {
        const tickErrors = await linkWithMappingError();

        expect(await service.tick()).toMatchObject({ failed: 1 });
        expect(tickErrors).toHaveLength(1);
        expect(store.auctionLinks.get("sale-1")?.lastError).toContain("internet surcharge");

        expect(await service.tick()).toMatchObject({ failed: 1 });
        expect(await service.tick()).toMatchObject({ failed: 1 });
        expect(tickErrors).toHaveLength(1);
      });

      it("is reported again when the message changes", async () => {
        const tickErrors = await linkWithMappingError();
        await service.tick();
        const sale = store.sales.get("sale-1");
        if (!sale) throw new Error("missing sale");
        store.sales.set("sale-1", {
          ...sale,
          buyerPremiumTiers: [{ fromAmount: "0", toAmount: null, rate: "0.25" }] as never,
        });

        await service.tick();
        await service.tick();

        expect(tickErrors).toHaveLength(2);
      });

      it("is reported again when it returns after a push succeeded", async () => {
        const tickErrors = await linkWithMappingError();
        await service.tick();
        expect(tickErrors).toHaveLength(1);
        const live = store.sales.get("sale-1");
        if (!live) throw new Error("missing sale");

        store.sales.set("sale-1", {
          ...live,
          atgSettings: { ...live.atgSettings, auctionType: "Timed" },
        });
        expect(await service.tick()).toMatchObject({ pushed: 1, failed: 0 });
        store.sales.set("sale-1", live);
        store.changedSales = new Set(["sale-1"]);

        expect(await service.tick()).toMatchObject({ failed: 1 });
        expect(tickErrors).toHaveLength(2);
      });

      it("is not repeated when the message is never stored on the link", async () => {
        const tickErrors = await linkWithMappingError();
        await service.tick();
        await store.saveAuctionLink("sale-1", { lastError: null });

        await service.tick();

        expect(tickErrors).toHaveLength(1);
      });
    });

    it("keeps reporting gateway errors on every tick", async () => {
      const { tickErrors } = withHooks();
      await service.publishSale("sale-1");
      gateway.failNext("getLots", transient("getLots"));
      gateway.failNext("getLots", transient("getLots"), 0);

      await service.tick();
      await service.tick();

      expect(tickErrors).toHaveLength(2);
    });

    it("does not re-send an unchanged auction while a lot error keeps the sale re-pushing", async () => {
      withHooks();
      await service.pushSale("sale-1");
      await store.saveAuctionLink("sale-1", { lastError: "Lot 2: needs a lot number" });
      gateway.calls.length = 0;

      await service.tick();

      expect(gateway.ops()).not.toContain("updateAuction");
      expect(gateway.ops()).not.toContain("createAuction");
    });
  });

  describe("fee read-back", () => {
    const atgHolds = (fees: Partial<AtgRemoteAuctionFees>) =>
      testRemoteAuction({
        fees: {
          buyersPremium: 25,
          buyersPremiumVatRate: 0.2,
          internetSurchargeRate: 3,
          internetSurchargeVatRate: 0.2,
          ...fees,
        },
      });
    let mismatches: Array<[string, string]>;

    beforeEach(() => {
      mismatches = [];
      service = new AtgSyncService({
        gateway,
        store,
        imagePreparer: images,
        config: testAtgConfig,
        now: () => NOW,
        onFeeMismatch: (saleId, message) => mismatches.push([saleId, message]),
      });
    });

    it("reads the auction back once after a create and stays quiet when ATG agrees", async () => {
      gateway.remoteAuctions.set("atg-auction-1", atgHolds({}));

      await service.pushSale("sale-1");

      expect(gateway.ops().filter((op) => op === "getAuction")).toHaveLength(1);
      expect(mismatches).toEqual([]);
      expect(store.auctionLinks.get("sale-1")?.lastError).toBeNull();
    });

    it("shows staff the difference and reports it once (VAT stored as 20 instead of 0.2)", async () => {
      gateway.remoteAuctions.set(
        "atg-auction-1",
        atgHolds({ buyersPremiumVatRate: 20, internetSurchargeVatRate: 20 }),
      );

      await service.pushSale("sale-1");

      const expected =
        "ATG holds different fees from LAX: Buyer's premium VAT: LAX sent 20% (0.2), ATG has 2000% (20); Internet surcharge VAT: LAX sent 20% (0.2), ATG has 2000% (20).";
      expect(store.auctionLinks.get("sale-1")?.lastError).toBe(expected);
      expect(mismatches).toEqual([["sale-1", expected]]);
    });

    it("does not block the lots when the fees differ", async () => {
      gateway.remoteAuctions.set("atg-auction-1", atgHolds({ internetSurchargeRate: 300 }));

      const summary = await service.pushSale("sale-1");

      expect(summary.failed).toBe(0);
      expect(gateway.ops()).toContain("createLot");
    });

    it("keeps lot failures visible next to the fee message", async () => {
      gateway.remoteAuctions.set("atg-auction-1", atgHolds({ buyersPremium: 0 }));
      gateway.failNext("createLot", rejected("createLot"));

      await service.pushSale("sale-1");

      const lastError = store.auctionLinks.get("sale-1")?.lastError ?? "";
      expect(lastError).toContain(
        "ATG holds different fees from LAX: Buyer's premium: LAX sent 25%",
      );
      expect(lastError).toContain("createLot");
    });

    it("tolerates ATG rounding inside 1e-6", async () => {
      gateway.remoteAuctions.set("atg-auction-1", atgHolds({ buyersPremiumVatRate: 0.2 + 1e-8 }));

      await service.pushSale("sale-1");

      expect(mismatches).toEqual([]);
    });

    it("reads again after an update, but not for a push that changed nothing", async () => {
      gateway.remoteAuctions.set("atg-auction-1", atgHolds({}));
      await service.pushSale("sale-1");
      gateway.calls.length = 0;

      await service.pushSale("sale-1");
      expect(gateway.ops()).not.toContain("getAuction");

      const sale = store.sales.get("sale-1");
      if (!sale) throw new Error("missing sale");
      store.sales.set("sale-1", { ...sale, title: "Renamed" });
      await service.pushSale("sale-1");
      expect(gateway.ops().filter((op) => op === "getAuction")).toHaveLength(1);
    });

    it("keeps checking, without re-reporting, until ATG agrees", async () => {
      gateway.remoteAuctions.set("atg-auction-1", atgHolds({ buyersPremium: 0 }));
      await service.pushSale("sale-1");
      await service.pushSale("sale-1");

      expect(mismatches).toHaveLength(1);
      expect(store.auctionLinks.get("sale-1")?.lastError).toContain("different fees");

      gateway.remoteAuctions.set("atg-auction-1", atgHolds({}));
      await service.pushSale("sale-1");

      expect(store.auctionLinks.get("sale-1")?.lastError).toBeNull();
    });

    it("ignores a failed read-back and an auction ATG cannot find", async () => {
      gateway.failNext("getAuction", transient("getAuction"));
      await expect(service.pushSale("sale-1")).resolves.toMatchObject({ failed: 0 });

      store.auctionLinks.clear();
      gateway.remoteAuctions.clear();
      await expect(service.pushSale("sale-1")).resolves.toMatchObject({ failed: 0 });
      expect(mismatches).toEqual([]);
    });
  });

  describe("fees survive other writes to lastError", () => {
    const wrongVat = () =>
      testRemoteAuction({
        fees: {
          buyersPremium: 25,
          buyersPremiumVatRate: 20,
          internetSurchargeRate: 3,
          internetSurchargeVatRate: 0.2,
        },
      });
    const showing = "ATG holds different fees from LAX: Buyer's premium VAT";
    let mismatches: string[];

    beforeEach(() => {
      mismatches = [];
      service = new AtgSyncService({
        gateway,
        store,
        imagePreparer: images,
        config: testAtgConfig,
        now: () => NOW,
        onFeeMismatch: (_saleId, message) => mismatches.push(message),
      });
      gateway.remoteAuctions.set("atg-auction-1", wrongVat());
    });

    const reads = () => gateway.ops().filter((op) => op === "getAuction").length;

    it("keeps the message through publish, and the next tick still reads the fees", async () => {
      await service.publishSale("sale-1");

      expect(store.auctionLinks.get("sale-1")).toMatchObject({ remoteStatus: "published" });
      expect(store.auctionLinks.get("sale-1")?.lastError).toContain(showing);
      gateway.calls.length = 0;

      await service.tick();

      // The fee check and the poll each read the auction.
      expect(reads()).toBe(2);
      expect(store.auctionLinks.get("sale-1")?.lastError).toContain(showing);
      expect(mismatches).toHaveLength(1);
    });

    it("keeps the message when publish is refused by ATG", async () => {
      gateway.failNext("publishAuction", rejected("publishAuction"));

      await expect(service.publishSale("sale-1")).rejects.toBeDefined();

      const lastError = store.auctionLinks.get("sale-1")?.lastError ?? "";
      expect(lastError).toContain(showing);
      expect(lastError).toContain("ATG did not publish");
    });

    it("keeps the message when staff publish in Toolbox and the tick records it", async () => {
      await service.pushSale("sale-1");
      gateway.remoteAuctions.set("atg-auction-1", {
        ...wrongVat(),
        isApproved: true,
        isPublished: true,
      });

      await service.tick();
      expect(store.auctionLinks.get("sale-1")).toMatchObject({ remoteStatus: "published" });
      expect(store.auctionLinks.get("sale-1")?.lastError).toContain(showing);
      gateway.calls.length = 0;

      await service.tick();

      // The fee check and the poll each read the auction.
      expect(reads()).toBe(2);
    });

    it("keeps the message through close and through a failed or recovered poll", async () => {
      await service.publishSale("sale-1");
      gateway.failNext("getLots", transient("getLots"));
      await expect(service.pollSale("sale-1")).rejects.toBeDefined();
      expect(store.auctionLinks.get("sale-1")?.lastError).toMatch(/Poll failed/);
      expect(store.auctionLinks.get("sale-1")?.lastError).toContain(showing);

      await service.pollSale("sale-1");
      const afterPoll = store.auctionLinks.get("sale-1")?.lastError ?? "";
      expect(afterPoll).toContain(showing);
      expect(afterPoll).not.toContain("Poll failed");

      await service.closeSale("sale-1");
      expect(store.auctionLinks.get("sale-1")?.lastError).toContain(showing);
    });

    it("keeps the message when a later push fails on the auction itself", async () => {
      await service.pushSale("sale-1");
      const sale = store.sales.get("sale-1");
      if (!sale) throw new Error("missing sale");
      store.sales.set("sale-1", { ...sale, title: "Renamed" });
      gateway.failNext("updateAuction", rejected("updateAuction"));

      await expect(service.pushSale("sale-1")).rejects.toBeDefined();

      expect(store.auctionLinks.get("sale-1")?.lastError).toContain(showing);
    });

    it("reports the same mismatch once, comparing the whole message", async () => {
      await service.pushSale("sale-1");
      await service.pushSale("sale-1");
      expect(mismatches).toHaveLength(1);

      gateway.remoteAuctions.set("atg-auction-1", {
        ...wrongVat(),
        fees: { ...wrongVat().fees, buyersPremium: 99 },
      });
      await service.pushSale("sale-1");

      expect(mismatches).toHaveLength(2);
    });
  });

  describe("fees of auctions pushed before this process started", () => {
    it("reads each auction's fees once on the first tick even when nothing changed", async () => {
      await service.publishSale("sale-1");
      const restarted = new AtgSyncService({
        gateway,
        store,
        imagePreparer: images,
        config: testAtgConfig,
        now: () => NOW,
        onFeeMismatch: () => undefined,
      });
      gateway.remoteAuctions.set(
        "atg-auction-1",
        testRemoteAuction({
          fees: {
            buyersPremium: 25,
            buyersPremiumVatRate: 20,
            internetSurchargeRate: 3,
            internetSurchargeVatRate: 20,
          },
        }),
      );
      gateway.calls.length = 0;

      await restarted.tick();

      // The fee check and the poll each read the auction.
      expect(gateway.ops().filter((op) => op === "getAuction")).toHaveLength(2);
      expect(store.auctionLinks.get("sale-1")?.lastError).toContain("ATG holds different fees");

      await store.saveAuctionLink("sale-1", { lastError: null });
      gateway.remoteAuctions.set("atg-auction-1", testRemoteAuction({}));
      gateway.calls.length = 0;
      await restarted.tick();
      // Fees were verified already: only the poll reads the auction.
      expect(gateway.ops().filter((op) => op === "getAuction")).toHaveLength(1);
    });

    it("clears a stale message once ATG agrees, and reports each wrong set once", async () => {
      const reports: string[] = [];
      await service.publishSale("sale-1");
      await store.saveAuctionLink("sale-1", {
        lastError: "ATG holds different fees from LAX: Buyer's premium: LAX sent 25%, ATG has 0%.",
      });
      const restarted = new AtgSyncService({
        gateway,
        store,
        imagePreparer: images,
        config: testAtgConfig,
        now: () => NOW,
        onFeeMismatch: (_saleId, message) => reports.push(message),
      });
      gateway.remoteAuctions.set(
        "atg-auction-1",
        testRemoteAuction({
          fees: {
            buyersPremium: 25,
            buyersPremiumVatRate: 0.2,
            internetSurchargeRate: 3,
            internetSurchargeVatRate: 0.2,
          },
        }),
      );

      await restarted.tick();

      expect(store.auctionLinks.get("sale-1")?.lastError).toBeNull();
      expect(reports).toEqual([]);
    });

    it("does not check the fees of closed auctions", async () => {
      await service.publishSale("sale-1");
      await service.closeSale("sale-1");
      const restarted = new AtgSyncService({
        gateway,
        store,
        imagePreparer: images,
        config: testAtgConfig,
        now: () => NOW,
      });
      gateway.calls.length = 0;

      await restarted.tick();

      // The poll still reads a closed auction; the fee check does not.
      expect(gateway.ops().filter((op) => op === "getAuction")).toHaveLength(1);
    });
  });

  describe("a sale row that is gone", () => {
    it("polls a published auction but never pushes or checks approval", async () => {
      await service.publishSale("sale-1");
      store.sales.delete("sale-1");
      gateway.calls.length = 0;

      expect(await service.tick()).toEqual({ pushed: 0, polled: 1, failed: 0 });
      expect(gateway.ops()).toEqual(["getAuction", "getLots", "getSaleResults"]);
    });

    it("polls a closed link whose sale went live on lax.bid but never pushes it", async () => {
      await service.publishSale("sale-1");
      await service.closeSale("sale-1");
      const sale = store.sales.get("sale-1");
      if (!sale) throw new Error("missing sale");
      store.sales.set("sale-1", { ...sale, saleStatus: "active" });
      store.changedSales = new Set(["sale-1"]);
      gateway.calls.length = 0;

      const result = await service.tick();

      expect(gateway.ops()).not.toContain("updateAuction");
      expect(result.pushed).toBe(0);
      expect(result.polled).toBe(1);
    });

    it("does not push or approve a link that was only created", async () => {
      await service.pushSale("sale-1");
      store.sales.delete("sale-1");
      gateway.calls.length = 0;

      expect(await service.tick()).toEqual({ pushed: 0, polled: 0, failed: 0 });
      expect(gateway.ops()).toEqual([]);
    });
  });

  describe("one platform per sale", () => {
    it("refuses to create an ATG auction for a sale published on lax.bid", async () => {
      const sale = store.sales.get("sale-1");
      if (!sale) throw new Error("fixture missing");
      store.sales.set("sale-1", { ...sale, saleStatus: "scheduled" });

      await expect(service.pushSale("sale-1")).rejects.toBeInstanceOf(AtgSyncPreconditionError);
      expect(gateway.ops()).not.toContain("createAuction");
    });

    it("re-checks ownership before publishing on ATG", async () => {
      await service.pushSale("sale-1");
      const sale = store.sales.get("sale-1");
      if (!sale) throw new Error("fixture missing");
      store.sales.set("sale-1", { ...sale, saleStatus: "scheduled" });
      gateway.calls.length = 0;

      await expect(service.publishSale("sale-1")).rejects.toBeInstanceOf(AtgSyncPreconditionError);
      expect(gateway.ops()).not.toContain("publishAuction");
    });

    it("refuses banded buyer's premium before calling ATG", async () => {
      const sale = store.sales.get("sale-1");
      if (!sale) throw new Error("fixture missing");
      store.sales.set("sale-1", {
        ...sale,
        buyerPremiumTiers: [{ hammerThresholdMinor: 100_000, rate: "0.25" }],
      });

      await expect(service.pushSale("sale-1")).rejects.toThrow(
        "ATG needs a single flat buyer's premium; remove the bands.",
      );
      expect(gateway.ops()).toEqual([]);
    });
  });

  describe("pollSale error recovery", () => {
    it("clears its own poll error after a successful poll but keeps push errors", async () => {
      await service.publishSale("sale-1");
      gateway.failNext("getLots", transient("getLots"));
      await expect(service.pollSale("sale-1")).rejects.toBeDefined();

      await service.pollSale("sale-1");
      expect(store.auctionLinks.get("sale-1")?.lastError).toBeNull();

      await store.saveAuctionLink("sale-1", { lastError: "lot 2: rejected" });
      await service.pollSale("sale-1");
      expect(store.auctionLinks.get("sale-1")?.lastError).toBe("lot 2: rejected");
    });
  });
  describe("pollSale register recording", () => {
    const soldLot = (atgLotId: string, sold: boolean): AtgRemoteLot => ({
      ...remoteLot(atgLotId),
      sold,
      status: sold ? 4 : 2,
    });

    it("tells the register about each lot ATG reports sold, and only those", async () => {
      const recordSold = vi.fn(async () => ({ status: "moved" as const }));
      build();
      service = new AtgSyncService({
        gateway,
        store,
        imagePreparer: images,
        config: testAtgConfig,
        now: () => NOW,
        soldRegister: { recordSold },
      });
      await service.pushSale("sale-1");
      gateway.remoteLots = [soldLot("atg-lot-1", true), soldLot("atg-lot-2", false)];

      await service.pollSale("sale-1");

      expect(recordSold).toHaveBeenCalledTimes(1);
      expect(recordSold).toHaveBeenCalledWith("lot-1");
    });

    it("takes sold and hammer from the sale results when the lot list still says unsold", async () => {
      const state = new Set<string>();
      const moves: string[] = [];
      // Like the real register: a repeated record of the same lot changes nothing.
      const recordSold = vi.fn(async (lotId: string) => {
        if (state.has(lotId)) return { status: "unchanged" as const };
        state.add(lotId);
        moves.push(lotId);
        return { status: "moved" as const };
      });
      service = new AtgSyncService({
        gateway,
        store,
        imagePreparer: images,
        config: testAtgConfig,
        now: () => NOW,
        soldRegister: { recordSold },
      });
      await service.pushSale("sale-1");
      gateway.remoteLots = [soldLot("atg-lot-1", false), soldLot("atg-lot-2", false)];
      gateway.saleResults = [
        {
          atgLotId: "atg-lot-1",
          lotNumber: "1",
          lotStatus: "Sold",
          numberOfBids: 5,
          paddleNumber: "42",
          hammerPrice: 800,
          totalHammerPrice: 800,
          endTimeUtc: null,
        },
        {
          atgLotId: "atg-lot-2",
          lotNumber: "2",
          lotStatus: "NotSold",
          numberOfBids: 2,
          paddleNumber: "7",
          hammerPrice: 300,
          totalHammerPrice: 300,
          endTimeUtc: null,
        },
      ];

      await service.pollSale("sale-1");
      await service.pollSale("sale-1");

      expect(store.lotLinks.get("lot-1")).toMatchObject({
        sold: true,
        hammerPrice: 800,
        numberOfBids: 5,
      });
      expect(store.lotLinks.get("lot-1")?.status).toBe(Number(ATG_SOLD_LOT_STATUS_CODE));
      expect(store.lotLinks.get("lot-2")).toMatchObject({
        sold: false,
        status: Number(ATG_NOT_SOLD_LOT_STATUS_CODE),
        hammerPrice: null,
      });
      expect(moves).toEqual(["lot-1"]);
      expect(store.auctionLinks.get("sale-1")?.resultsSnapshot).toEqual(gateway.saleResults);
    });

    it("keeps the stored results and reports when the register write fails", async () => {
      const onTickError = vi.fn();
      const recordSold = vi.fn(async () => {
        throw new Error("register down");
      });
      service = new AtgSyncService({
        gateway,
        store,
        imagePreparer: images,
        config: testAtgConfig,
        now: () => NOW,
        soldRegister: { recordSold },
        onTickError,
      });
      await service.pushSale("sale-1");
      gateway.remoteLots = [soldLot("atg-lot-1", true)];

      await expect(service.pollSale("sale-1")).resolves.toBeUndefined();

      expect(store.lotLinks.get("lot-1")).toMatchObject({ sold: true });
      expect(onTickError).toHaveBeenCalledWith("sale-1", expect.any(Error));
    });
  });
});
