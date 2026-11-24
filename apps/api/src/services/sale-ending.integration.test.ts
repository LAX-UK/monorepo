import { createDb } from "@auction/db";
import { bid, legalEntity, lot, sale } from "@auction/db/schema";
import { SaleLifecycleService } from "@auction/lot-lifecycle-app";
import { DrizzleRepositoryFactory, DrizzleSaleRepository } from "@auction/persistence/repositories";
import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../testing/identity-user-fixtures.js";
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

  it("settles a lot with bids when a saleroom sale is ended by hand, like a normal close", async () => {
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
    expect(await lotById(biddingLot)).toMatchObject({ status: "ended", winnerId: buyerUserId });
    const winning = await db.select().from(bid).where(eq(bid.lotId, biddingLot));
    expect(winning).toHaveLength(1);
    expect(winning[0]?.isWinning).toBe(true);
    expect(await lotById(bareLot)).toMatchObject({ status: "ended", winnerId: null });
    expect(await lotById(scheduledLot)).toMatchObject({ status: "ended", winnerId: null });
  });

  it("reaches ended when one of the lots was voided at close", async () => {
    await db
      .insert(lot)
      .values([lotRow(endedLot, "ended"), { ...lotRow(voidedLot, "voided"), voidedReason: "x" }]);

    await new SaleLifecycleService(saleRepo, repos.root.lot).reconcileSaleStatuses();

    expect(await saleStatus()).toBe("ended");
  });
});
