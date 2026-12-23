import { createDb } from "@auction/db";
import { bid, legalEntity, lot, sale } from "@auction/db/schema";
import { SaleLifecycleService } from "@auction/lot-lifecycle-app";
import {
  DrizzleRepositoryFactory,
  DrizzleSaleRepository,
  DrizzleTransactionRunner,
} from "@auction/persistence/repositories";
import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../testing/identity-user-fixtures.js";
import type { IDomainEventSink } from "./domain-event-sink.js";
import type { ILotLifecycleRecorder } from "./interfaces/lot-lifecycle-recorder.js";
import type { LotLifecycleRecording } from "./lot-lifecycle-recording.service.js";
import { createLotLifecycleTestStack } from "./lot-lifecycle/lot-lifecycle.test-helpers.js";
import { SaleStatusTransitionService } from "./sale-status-transition.service.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("how a sale reaches ended (integration)", () => {
  const sellerUserId = "saleend_seller_u";
  const buyerUserId = "saleend_buyer_u";
  const sellerLeId = "88888888-8888-4888-8888-888888888881";
  const buyerLeId = "88888888-8888-4888-8888-888888888882";
  const saleId = "99999999-9999-4999-8999-999999999991";
  const biddingLot = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
  const bareLot = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
  const voidedLot = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3";
  const endedLot = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4";
  const scheduledLot = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5";
  const lotIds = [biddingLot, bareLot, voidedLot, endedLot, scheduledLot];

  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const repos = new DrizzleRepositoryFactory(db);
  const saleRepo = new DrizzleSaleRepository(db);

  async function cleanup(): Promise<void> {
    await db.delete(bid).where(inArray(bid.lotId, lotIds));
    await db.delete(lot).where(inArray(lot.id, lotIds));
    await db.delete(sale).where(eq(sale.id, saleId));
    await db.delete(legalEntity).where(inArray(legalEntity.id, [sellerLeId, buyerLeId]));
    await deleteIdentityUserFixtures(db, [sellerUserId, buyerUserId]);
  }

  function lotRow(id: string, status: "active" | "scheduled" | "ended" | "voided") {
    const t = new Date();
    return {
      id,
      saleId,
      sellerLegalEntityId: sellerLeId,
      title: "Sale ending lot",
      images: [],
      auctionType: "english" as const,
      startingPrice: "100.00",
      currentPrice: "100.00",
      minBidIncrement: "10.00",
      startTime: new Date(t.getTime() - 86_400_000),
      // Still open: the clock would not close it, only the saleroom's decision does.
      endTime: new Date(t.getTime() + 86_400_000),
      status,
    };
  }

  beforeEach(async () => {
    await cleanup();
    const t = new Date();
    await seedIdentityUserFixtures(db, [
      { id: sellerUserId, name: "Seller", email: `${sellerUserId}@integration.test` },
      { id: buyerUserId, name: "Buyer", email: `${buyerUserId}@integration.test` },
    ]);
    await db.insert(legalEntity).values([
      {
        id: sellerLeId,
        displayName: "Seller",
        kind: "individual",
        subkind: "private_collector",
        createdByUserId: sellerUserId,
        status: "approved",
      },
      {
        id: buyerLeId,
        displayName: "Buyer",
        kind: "individual",
        subkind: "private_collector",
        createdByUserId: buyerUserId,
        status: "approved",
      },
    ]);
    await db.insert(sale).values({
      id: saleId,
      title: "Sale ending",
      deliveryMode: "onsite",
      status: "active",
      startTime: new Date(t.getTime() - 86_400_000),
      endTime: new Date(t.getTime() + 86_400_000),
      createdByLegalEntityId: sellerLeId,
    });
  });

  afterEach(cleanup);

  const saleStatus = async () =>
    (await db.select().from(sale).where(eq(sale.id, saleId)))[0]?.status;
  const lotById = async (id: string) => (await db.select().from(lot).where(eq(lot.id, id)))[0];

  it("closes a lot with a qualifying bid unsold when a saleroom sale is ended by hand", async () => {
    await db.insert(lot).values([lotRow(biddingLot, "active"), lotRow(bareLot, "active")]);
    await db.insert(lot).values(lotRow(scheduledLot, "scheduled"));
    await db.insert(bid).values({
      lotId: biddingLot,
      bidderId: buyerUserId,
      buyerLegalEntityId: buyerLeId,
      amount: "150.00",
      isWinning: true,
    });
    const service = new SaleStatusTransitionService(
      saleRepo,
      repos.root.lot,
      null,
      null,
      null,
      null,
      null,
      false,
      repos,
      undefined,
      createLotLifecycleTestStack({ repos }),
    );

    const result = await service.markOnsiteSaleEnded("staff", saleId, undefined, ["administrator"]);

    expect(result.isOk()).toBe(true);
    expect(await saleStatus()).toBe("ended");
    expect(await lotById(biddingLot)).toMatchObject({ status: "ended", winnerId: null });
    const bids = await db.select().from(bid).where(eq(bid.lotId, biddingLot));
    expect(bids).toHaveLength(1);
    expect(bids[0]?.isWinning).toBe(false);
    expect(await lotById(bareLot)).toMatchObject({ status: "ended", winnerId: null });
    expect(await lotById(scheduledLot)).toMatchObject({ status: "ended", winnerId: null });
  });

  it("ends a sale that holds a draft lot, closing the lots being bid on unsold and leaving the draft alone", async () => {
    await db.insert(lot).values([lotRow(biddingLot, "active"), lotRow(scheduledLot, "scheduled")]);
    await db.insert(lot).values({ ...lotRow(bareLot, "scheduled"), status: "draft" });
    await db.insert(bid).values({
      lotId: biddingLot,
      bidderId: buyerUserId,
      buyerLegalEntityId: buyerLeId,
      amount: "150.00",
      isWinning: true,
    });
    const { service, published } = productionService();

    const result = await service.markOnsiteSaleEnded("staff", saleId, undefined, ["administrator"]);

    expect(result.isOk()).toBe(true);
    expect(await saleStatus()).toBe("ended");
    expect(await lotById(biddingLot)).toMatchObject({ status: "ended", winnerId: null });
    expect(await lotById(scheduledLot)).toMatchObject({ status: "ended", winnerId: null });
    expect(await lotById(bareLot)).toMatchObject({ status: "draft" });
    expect(published.filter((e) => e === "sale.ended")).toHaveLength(1);
  });

  it("reaches ended when one of the lots was voided at close", async () => {
    await db
      .insert(lot)
      .values([lotRow(endedLot, "ended"), { ...lotRow(voidedLot, "voided"), voidedReason: "x" }]);

    await new SaleLifecycleService(saleRepo, repos.root.lot).reconcileSaleStatuses();

    expect(await saleStatus()).toBe("ended");
  });

  /** The production wiring: real transaction runner, with recorded events counted. */
  function productionService(hooks: { onSecondLotRead?: () => Promise<void> } = {}) {
    const recordedEnded: string[] = [];
    const published: string[] = [];
    const triggers: Record<string, string> = {};
    const recorder = {
      recordEnded: async (
        _tx: unknown,
        input: { lot: { id: string }; payload: { trigger: string } },
      ) => {
        recordedEnded.push(input.lot.id);
        triggers[input.lot.id] = input.payload.trigger;
      },
    } as unknown as ILotLifecycleRecorder;
    const sink = {
      withTx: () => ({
        publish: async (e: { eventType: string }) => {
          published.push(e.eventType);
        },
      }),
      publish: async (e: { eventType: string }) => {
        published.push(e.eventType);
      },
    } as unknown as IDomainEventSink;
    let reads = 0;
    const lotRepo = Object.create(repos.root.lot) as typeof repos.root.lot;
    lotRepo.findBySaleId = async (id: string) => {
      const rows = await repos.root.lot.findBySaleId(id);
      reads += 1;
      // The second read happens inside the sale-end transaction, after the sale row is locked.
      if (reads === 2) await hooks.onSecondLotRead?.();
      return rows;
    };
    const service = new SaleStatusTransitionService(
      saleRepo,
      lotRepo,
      null,
      new DrizzleTransactionRunner(db),
      sink,
      recorder,
      null,
      false,
      repos,
      undefined,
      createLotLifecycleTestStack({
        repos,
        lotLifecycleRecording: recorder as unknown as LotLifecycleRecording,
      }),
    );
    return { service, recordedEnded, published, triggers };
  }

  it("ends the sale once when two ends race: one sale.ended, one lot.ended per scheduled lot", async () => {
    await db.insert(lot).values([lotRow(biddingLot, "active"), lotRow(scheduledLot, "scheduled")]);
    await db.insert(bid).values({
      lotId: biddingLot,
      bidderId: buyerUserId,
      buyerLegalEntityId: buyerLeId,
      amount: "150.00",
      isWinning: true,
    });
    const { service, recordedEnded, published, triggers } = productionService();

    const results = await Promise.all([
      service.markOnsiteSaleEnded("staff", saleId, undefined, ["administrator"]),
      service.markOnsiteSaleEnded("staff", saleId, undefined, ["administrator"]),
    ]);

    expect(results.every((r) => r.isOk())).toBe(true);
    expect(published.filter((e) => e === "sale.ended")).toHaveLength(1);
    expect(recordedEnded.filter((id) => id === scheduledLot)).toHaveLength(1);
    expect(await saleStatus()).toBe("ended");
    expect(await lotById(biddingLot)).toMatchObject({ status: "ended", winnerId: null });
    // The journal shows the sale end closed the lot being bid on, not a clerk's hammer.
    expect(triggers[biddingLot]).toBe("onsite_sale_end");
    expect(recordedEnded.filter((id) => id === biddingLot)).toHaveLength(1);
  });

  it("closes a scheduled lot that goes on the block, and is bid on, unsold while the sale is ending", async () => {
    await db.insert(lot).values(lotRow(scheduledLot, "scheduled"));
    const { service, published } = productionService({
      onSecondLotRead: async () => {
        await db.update(lot).set({ status: "active" }).where(eq(lot.id, scheduledLot));
        await db.insert(bid).values({
          lotId: scheduledLot,
          bidderId: buyerUserId,
          buyerLegalEntityId: buyerLeId,
          amount: "150.00",
          isWinning: true,
        });
      },
    });

    const result = await service.markOnsiteSaleEnded("staff", saleId, undefined, ["administrator"]);

    expect(result.isOk()).toBe(true);
    expect(await saleStatus()).toBe("ended");
    expect(await lotById(scheduledLot)).toMatchObject({ status: "ended", winnerId: null });
    const bids = await db.select().from(bid).where(eq(bid.lotId, scheduledLot));
    expect(bids[0]?.isWinning).toBe(false);
    expect(published.filter((e) => e === "sale.ended")).toHaveLength(1);
  });

  it("settles a passed-reserve lot as no sale and clears its winning bid", async () => {
    await db.insert(lot).values({ ...lotRow(biddingLot, "active"), reservePrice: "500.00" });
    await db.insert(bid).values({
      lotId: biddingLot,
      bidderId: buyerUserId,
      buyerLegalEntityId: buyerLeId,
      amount: "150.00",
      isWinning: true,
    });
    const { service } = productionService();

    const result = await service.markOnsiteSaleEnded("staff", saleId, undefined, ["administrator"]);

    expect(result.isOk()).toBe(true);
    expect(await lotById(biddingLot)).toMatchObject({ status: "ended", winnerId: null });
    const bids = await db.select().from(bid).where(eq(bid.lotId, biddingLot));
    expect(bids[0]?.isWinning).toBe(false);
  });

  it("leaves a lot already hammered in the room as sold when the sale is ended", async () => {
    await db.insert(lot).values([
      {
        ...lotRow(endedLot, "ended"),
        winnerId: buyerUserId,
        buyerLegalEntityId: buyerLeId,
        currentPrice: "150.00",
      },
      lotRow(biddingLot, "active"),
    ]);
    const { service } = productionService();

    const result = await service.markOnsiteSaleEnded("staff", saleId, undefined, ["administrator"]);

    expect(result.isOk()).toBe(true);
    expect(await lotById(endedLot)).toMatchObject({ status: "ended", winnerId: buyerUserId });
    expect(await lotById(biddingLot)).toMatchObject({ status: "ended", winnerId: null });
  });
});
