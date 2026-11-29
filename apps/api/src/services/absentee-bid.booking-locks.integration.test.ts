import { createDb } from "@auction/db";
import {
  absenteeBid,
  legalEntity,
  legalEntityBiddingLimit,
  legalEntityMember,
  lot,
} from "@auction/db/schema";
import { DrizzleRepositoryFactory } from "@auction/persistence/repositories";
import {
  DrizzleAbsenteeBidRepository,
  DrizzleTransactionRunner,
  createDrizzleLegalEntityRepository,
} from "@auction/persistence/repositories";
import { and, eq, inArray, sql } from "drizzle-orm";
import { ok } from "neverthrow";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBidAuthority, createBiddingLimitGate } from "../container/create-bid-eligibility.js";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../testing/identity-user-fixtures.js";
import { AbsenteeBidService } from "./absentee-bid.service.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe.skipIf(!HAS_DB)("booking an absentee maximum under real locks (integration)", () => {
  const sellerUserId = "absbook_seller_u";
  const ownerUserId = "absbook_owner_u";
  const sellerLeId = "88888888-8888-4888-8888-888888888881";
  const orgLeId = "88888888-8888-4888-8888-888888888882";
  const lotIds = ["99999999-9999-4999-8999-999999999991", "99999999-9999-4999-8999-999999999992"];
  const [lotA, lotB] = lotIds as [string, string];

  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const limitGate = createBiddingLimitGate(db);
  const repos = new DrizzleRepositoryFactory(db).root;
  const service = new AbsenteeBidService(
    new DrizzleAbsenteeBidRepository(db),
    { placeBid: vi.fn() } as never,
    repos.lot,
    createDrizzleLegalEntityRepository(db),
    null,
    { assertSelfServiceEligible: async () => ok(undefined) } as never,
    createBidAuthority(db),
    limitGate,
    null,
    null,
    new DrizzleTransactionRunner(db),
  );

  async function cleanup(): Promise<void> {
    await db.delete(absenteeBid).where(inArray(absenteeBid.lotId, lotIds));
    await db.delete(lot).where(inArray(lot.id, lotIds));
    await db
      .delete(legalEntityBiddingLimit)
      .where(eq(legalEntityBiddingLimit.legalEntityId, orgLeId));
    await db
      .delete(legalEntityMember)
      .where(inArray(legalEntityMember.legalEntityId, [sellerLeId, orgLeId]));
    await db.delete(legalEntity).where(inArray(legalEntity.id, [sellerLeId, orgLeId]));
    await deleteIdentityUserFixtures(db, [sellerUserId, ownerUserId]);
  }

  beforeEach(async () => {
    await cleanup();
    const t = new Date();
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
    ]);
    await db.insert(legalEntityMember).values([
      { legalEntityId: sellerLeId, userId: sellerUserId, role: "owner", acceptedAt: t },
      { legalEntityId: orgLeId, userId: ownerUserId, role: "owner", acceptedAt: t },
    ]);
    await db.insert(lot).values(
      lotIds.map((id) => ({
        id,
        sellerLegalEntityId: sellerLeId,
        title: "Absentee booking lot",
        images: [],
        auctionType: "english" as const,
        startingPrice: "100.00",
        currentPrice: "100.00",
        minBidIncrement: "10.00",
        startTime: new Date(t.getTime() + 86_400_000),
        endTime: new Date(t.getTime() + 2 * 86_400_000),
        status: "scheduled" as const,
      })),
    );
    await db.insert(legalEntityBiddingLimit).values({
      legalEntityId: orgLeId,
      limitAmount: "1000.00",
      setByUserId: ownerUserId,
    });
  });

  afterEach(cleanup);

  /** Polls `pg_locks` until some backend is waiting on a lock it has not been granted. */
  async function waitForBlockedLockRequest(timeoutMs = 10_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const { rows } = (await db.execute(
        sql`select 1 from pg_locks where not granted and pid <> pg_backend_pid() limit 1`,
      )) as unknown as { rows: unknown[] };
      if (rows.length > 0) return;
      await sleep(20);
    }
    throw new Error("the booking never waited on the lot lock");
  }

  const book = (lotId: string, maxAmount: number) =>
    service.schedule({
      userId: ownerUserId,
      lotId,
      buyerLegalEntityId: orgLeId,
      maxAmount,
    });

  it("does not deadlock with a bid that holds the lot and then takes the organisation lock", async () => {
    // What the bid pipeline does at lot opening: lot row first, then the organisation's limit
    // lock. The booking starts while the lot is held and must wait for it, not take the
    // organisation lock first and meet the bid in the middle.
    let lotHeld!: () => void;
    const lotIsHeld = new Promise<void>((resolve) => {
      lotHeld = resolve;
    });
    let releaseBid!: () => void;
    const bidMayContinue = new Promise<void>((resolve) => {
      releaseBid = resolve;
    });
    const bidSide = db.transaction(async (tx) => {
      await tx.execute(sql`select id from lot where id = ${lotA} for update`);
      lotHeld();
      await bidMayContinue;
      const decision = await limitGate.checkInTransaction(tx, {
        legalEntityId: orgLeId,
        placedByUserId: ownerUserId,
        lotId: lotA,
        saleId: null,
        amount: 300,
        authority: { allowed: true, bidLimit: null } as never,
      });
      return decision.isOk();
    });
    await lotIsHeld;
    const booking = book(lotA, 500);
    // Hold the bid back until the booking is genuinely blocked on the lot row it holds.
    await waitForBlockedLockRequest();
    releaseBid();

    const [bidOk, booked] = await Promise.all([bidSide, booking]);

    expect(bidOk).toBe(true);
    expect(booked.isOk()).toBe(true);
    const rows = await db.select().from(absenteeBid).where(eq(absenteeBid.lotId, lotA));
    expect(rows).toHaveLength(1);
  });

  it("holds an organisation to its limit when two maximums are booked together", async () => {
    const results = await Promise.all([book(lotA, 600), book(lotB, 600)]);

    const outcomes = results.map((r) => (r.isOk() ? "booked" : r.error.code));
    expect(outcomes.sort()).toEqual(["booked", "organisation_limit_exceeded"]);
    const rows = await db.select().from(absenteeBid).where(inArray(absenteeBid.lotId, lotIds));
    expect(rows).toHaveLength(1);
  });

  it("replaces a maximum under the same locks, within the limit", async () => {
    expect((await book(lotA, 300)).isOk()).toBe(true);
    expect((await book(lotB, 500)).isOk()).toBe(true);

    const replaced = await book(lotA, 150);

    expect(replaced.isErr() ? replaced.error : "ok").toBe("ok");
    const tooHigh = await book(lotA, 700);
    expect(tooHigh.isErr() && tooHigh.error.code).toBe("organisation_limit_exceeded");
    const scheduled = await db
      .select({ amount: absenteeBid.maxAmount })
      .from(absenteeBid)
      .where(and(eq(absenteeBid.status, "scheduled"), inArray(absenteeBid.lotId, lotIds)));
    expect(scheduled.map((r) => r.amount).sort()).toEqual(["150.00", "500.00"]);
  });
});
