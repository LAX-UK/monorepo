import { BidPlacementLimitGuard, BidPrePlacementValidator } from "@auction/bidding-runtime";
import { createDb } from "@auction/db";
import {
  bid,
  legalEntity,
  legalEntityBiddingLimit,
  legalEntityMember,
  lot,
} from "@auction/db/schema";
import {
  DrizzleRepositoryFactory,
  createDrizzleLegalEntityRepository,
} from "@auction/persistence/repositories";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBidAuthority, createBiddingLimitGate } from "../container/create-bid-eligibility.js";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../testing/identity-user-fixtures.js";
import { AutoBidService } from "./auto-bid.service.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe.skipIf(!HAS_DB)("AutoBidService under real locks (integration)", () => {
  const sellerUserId = "autobid_seller_u";
  const ownerUserId = "autobid_owner_u";
  const sellerLeId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
  const orgLeId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
  const otherOrgLeId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3";
  const [lotA, lotB] = [
    "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
    "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2",
  ] as [string, string];
  const lotIds = [lotA, lotB];

  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const placeBid = vi.fn();
  const service = new AutoBidService({
    repos: new DrizzleRepositoryFactory(db),
    bidPlacer: { placeBid },
    prePlacement: null,
    limitGuard: new BidPlacementLimitGuard(createBidAuthority(db), createBiddingLimitGate(db)),
  });

  async function cleanup(): Promise<void> {
    await db.delete(bid).where(inArray(bid.lotId, lotIds));
    await db.delete(lot).where(inArray(lot.id, lotIds));
    await db
      .delete(legalEntityBiddingLimit)
      .where(eq(legalEntityBiddingLimit.legalEntityId, orgLeId));
    await db
      .delete(legalEntityMember)
      .where(inArray(legalEntityMember.legalEntityId, [sellerLeId, orgLeId, otherOrgLeId]));
    await db
      .delete(legalEntity)
      .where(inArray(legalEntity.id, [sellerLeId, orgLeId, otherOrgLeId]));
    await deleteIdentityUserFixtures(db, [sellerUserId, ownerUserId]);
  }

  async function leadFor(lotId: string, legalEntityId: string, max: string) {
    await db.insert(bid).values({
      lotId,
      bidderId: ownerUserId,
      buyerLegalEntityId: legalEntityId,
      amount: "110.00",
      isWinning: true,
      isAutoBid: true,
      maxAutoBidAmount: max,
      autoBidStepAmount: "10.00",
    });
  }

  beforeEach(async () => {
    await cleanup();
    const t = new Date();
    placeBid.mockReset();
    await seedIdentityUserFixtures(db, [
      { id: sellerUserId, name: "Seller", email: `${sellerUserId}@integration.test` },
      { id: ownerUserId, name: "Owner", email: `${ownerUserId}@integration.test` },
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
        id: orgLeId,
        displayName: "Northbank Gallery",
        kind: "organisation",
        subkind: "gallery",
        createdByUserId: ownerUserId,
        status: "approved",
      },
      {
        id: otherOrgLeId,
        displayName: "Southbank Gallery",
        kind: "organisation",
        subkind: "gallery",
        createdByUserId: ownerUserId,
        status: "approved",
      },
    ]);
    await db.insert(legalEntityMember).values([
      { legalEntityId: sellerLeId, userId: sellerUserId, role: "owner", acceptedAt: t },
      { legalEntityId: orgLeId, userId: ownerUserId, role: "owner", acceptedAt: t },
      { legalEntityId: otherOrgLeId, userId: ownerUserId, role: "owner", acceptedAt: t },
    ]);
    await db.insert(lot).values(
      lotIds.map((id) => ({
        id,
        sellerLegalEntityId: sellerLeId,
        title: "Auto-bid lot",
        images: [],
        auctionType: "english" as const,
        startingPrice: "100.00",
        currentPrice: "110.00",
        minBidIncrement: "10.00",
        startTime: new Date(t.getTime() - 86_400_000),
        endTime: new Date(t.getTime() + 86_400_000),
        status: "active" as const,
      })),
    );
    await db.insert(legalEntityBiddingLimit).values({
      legalEntityId: orgLeId,
      limitAmount: "1000.00",
      setByUserId: ownerUserId,
    });
  });

  afterEach(cleanup);

  const raise = (lotId: string, max: number) =>
    service.setAutoBid({
      lotId,
      placedByUserId: ownerUserId,
      buyerLegalEntityId: orgLeId,
      maxAutoBidAmount: max,
      autoBidStepAmount: 10,
    });

  const storedMax = async (lotId: string) =>
    (
      await db
        .select({ max: bid.maxAutoBidAmount })
        .from(bid)
        .where(and(eq(bid.lotId, lotId), eq(bid.isWinning, true)))
    )[0]?.max;

  it("holds the organisation to its limit when two leading maximums are raised together", async () => {
    await leadFor(lotA, orgLeId, "300.00");
    await leadFor(lotB, orgLeId, "300.00");

    const results = await Promise.all([raise(lotA, 600), raise(lotB, 600)]);

    const outcomes = results.map((r) => (r.isOk() ? "raised" : r.error.code));
    expect(outcomes.sort()).toEqual(["organisation_limit_exceeded", "raised"]);
    const stored = [await storedMax(lotA), await storedMax(lotB)].sort();
    expect(stored).toEqual(["300.00", "600.00"]);
  });

  it("refuses a member who already leads the lot for another account", async () => {
    await leadFor(lotA, otherOrgLeId, "300.00");

    const result = await raise(lotA, 600);

    expect(result.isErr() && result.error.code).toBe("leading_for_other_account");
    expect(result.isErr() && result.error.message).toBe(
      "You already lead this lot for another account.",
    );
    expect(placeBid).not.toHaveBeenCalled();
    expect(await storedMax(lotA)).toBe("300.00");
  });

  it("refuses a leading maximum raised for an organisation that may no longer bid, and keeps the old one", async () => {
    await leadFor(lotA, orgLeId, "300.00");
    await db.update(legalEntity).set({ status: "archived" }).where(eq(legalEntity.id, orgLeId));
    const checked = new AutoBidService({
      repos: new DrizzleRepositoryFactory(db),
      bidPlacer: { placeBid },
      prePlacement: new BidPrePlacementValidator(
        null,
        createDrizzleLegalEntityRepository(db),
        null,
      ),
      limitGuard: new BidPlacementLimitGuard(createBidAuthority(db), createBiddingLimitGate(db)),
    });

    const result = await checked.setAutoBid({
      lotId: lotA,
      placedByUserId: ownerUserId,
      buyerLegalEntityId: orgLeId,
      maxAutoBidAmount: 600,
      autoBidStepAmount: 10,
    });

    expect(result.isErr() && result.error.code).toBe("entity_not_authorised_to_bid");
    expect(placeBid).not.toHaveBeenCalled();
    expect(await storedMax(lotA)).toBe("300.00");
  });

  it("clears a maximum only after an in-flight bid has released the lot", async () => {
    await leadFor(lotA, orgLeId, "300.00");
    let heldUntil = 0;
    const inFlightBid = db.transaction(async (tx) => {
      await tx.execute(sql`select id from lot where id = ${lotA} for update`);
      await sleep(400);
      heldUntil = Date.now();
    });
    await sleep(100);

    const cleared = await service.clearAutoBid({ lotId: lotA, placedByUserId: ownerUserId });
    const clearedAt = Date.now();
    await inFlightBid;

    expect(cleared.isOk() && cleared.value.cleared).toBe(1);
    expect(clearedAt).toBeGreaterThanOrEqual(heldUntil);
    expect(await storedMax(lotA)).toBeNull();
  });
});
