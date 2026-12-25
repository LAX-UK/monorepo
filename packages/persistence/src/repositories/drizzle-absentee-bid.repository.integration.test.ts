import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { absenteeBid, bid as bidTable, legalEntity, lot, sale, user } from "@auction/db/schema";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DrizzleAbsenteeBidRepository } from "./drizzle-absentee-bid.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("DrizzleAbsenteeBidRepository scheduled reads (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const repo = new DrizzleAbsenteeBidRepository(db);
  const tag = randomUUID();
  const ownerId = `max-owner-${tag}`;
  const agentId = `max-agent-${tag}`;
  const orgId = randomUUID();
  const otherOrgId = randomUUID();
  const sellerId = randomUUID();
  const saleId = randomUUID();
  const lots = {
    inSale: randomUUID(),
    loose: randomUUID(),
    other: randomUUID(),
    settled: randomUUID(),
  };
  const now = new Date();
  const hour = 3_600_000;

  const newLot = (id: string, fields: Partial<typeof lot.$inferInsert> = {}) => ({
    id,
    title: `Maximum ${id.slice(0, 4)}`,
    images: [],
    auctionType: "english" as const,
    startingPrice: "100.00",
    currentPrice: "100.00",
    minBidIncrement: "10.00",
    startTime: new Date(now.getTime() + 24 * hour),
    endTime: new Date(now.getTime() + 48 * hour),
    status: "scheduled" as const,
    sellerLegalEntityId: sellerId,
    createdAt: now,
    updatedAt: now,
    ...fields,
  });

  beforeAll(async () => {
    for (const id of [ownerId, agentId]) {
      await db.insert(user).values({
        id,
        name: id,
        email: `${id}@integration.test`,
        emailVerified: true,
        createdAt: now,
        updatedAt: now,
      });
    }
    for (const [id, kind, subkind] of [
      [orgId, "organisation", "gallery"],
      [otherOrgId, "organisation", "gallery"],
      [sellerId, "individual", "private_collector"],
    ] as const) {
      await db.insert(legalEntity).values({
        id,
        displayName: `Maximum ${id.slice(0, 4)}`,
        kind,
        subkind,
        createdByUserId: ownerId,
        status: "approved",
        createdAt: now,
        updatedAt: now,
      });
    }
    await db.insert(sale).values({
      id: saleId,
      title: `Maximums ${tag.slice(0, 4)}`,
      status: "scheduled",
      startTime: new Date(now.getTime() + 24 * hour),
      endTime: new Date(now.getTime() + 48 * hour),
      createdByLegalEntityId: sellerId,
    });
    await db
      .insert(lot)
      .values([
        newLot(lots.inSale, { saleId }),
        newLot(lots.loose),
        newLot(lots.other, { saleId }),
        newLot(lots.settled),
      ]);
    // The owner leaves maximums for the organisation on two lots; the agent leaves one on a lot
    // of the same sale; the owner also leaves one for another organisation.
    await repo.insertScheduled({
      lotId: lots.inSale,
      userId: ownerId,
      buyerLegalEntityId: orgId,
      maxAmount: "900.00",
    });
    await repo.insertScheduled({
      lotId: lots.loose,
      userId: ownerId,
      buyerLegalEntityId: orgId,
      maxAmount: "500.00",
    });
    await repo.insertScheduled({
      lotId: lots.other,
      userId: agentId,
      buyerLegalEntityId: orgId,
      maxAmount: "300.00",
    });
    await repo.insertScheduled({
      lotId: lots.loose,
      userId: ownerId,
      buyerLegalEntityId: otherOrgId,
      maxAmount: "700.00",
    });
  });

  afterAll(async () => {
    const lotIds = Object.values(lots);
    await db.delete(absenteeBid).where(inArray(absenteeBid.lotId, lotIds));
    await db.delete(lot).where(inArray(lot.id, lotIds));
    await db.delete(sale).where(eq(sale.id, saleId));
    for (const id of [orgId, otherOrgId, sellerId]) {
      await db.delete(legalEntity).where(eq(legalEntity.id, id));
    }
    await db.delete(user).where(inArray(user.id, [ownerId, agentId]));
  });

  it("lists a person's own waiting maximums across their accounts, newest first", async () => {
    const rows = await repo.listScheduledForBidder(ownerId, 10);
    expect(rows.map((r) => r.maxAmount).sort()).toEqual(["500.00", "700.00", "900.00"]);
    expect(rows.every((r) => r.userId === ownerId)).toBe(true);
    expect(await repo.listScheduledForBidder(ownerId, 1)).toHaveLength(1);
  });

  it("lists an account's maximums, narrowed to one member or one sale", async () => {
    const everyone = await repo.listScheduledForBuyerAccount(orgId, null, 10);
    expect(everyone.map((r) => r.maxAmount).sort()).toEqual(["300.00", "500.00", "900.00"]);

    const own = await repo.listScheduledForBuyerAccount(orgId, agentId, 10);
    expect(own.map((r) => r.maxAmount)).toEqual(["300.00"]);

    const inSale = await repo.listScheduledForBuyerAccount(orgId, null, 10, saleId);
    expect(inSale.map((r) => r.maxAmount).sort()).toEqual(["300.00", "900.00"]);
  });

  it("counts the maximums waiting on a sale's lots", async () => {
    expect(await repo.countScheduledForSale(saleId)).toBe(2);
    expect(await repo.countScheduledForSale(randomUUID())).toBe(0);
  });

  it("replaces the caller's waiting maximum, keeping the old one on record, and only theirs", async () => {
    const [before] = await repo.listScheduledForLot(lots.inSale);
    const replaced = await repo.replaceScheduledAmount({
      lotId: lots.inSale,
      userId: ownerId,
      buyerLegalEntityId: orgId,
      maxAmount: "1200.00",
    });
    expect(replaced?.id).toBeTruthy();
    expect(replaced?.id).not.toBe(before?.id);
    const rows = await repo.listScheduledForLot(lots.inSale);
    expect(rows.map((r) => r.maxAmount)).toEqual(["1200.00"]);
    const [old] = await db
      .select()
      .from(absenteeBid)
      .where(eq(absenteeBid.id, before?.id ?? ""));
    expect(old).toMatchObject({
      maxAmount: "900.00",
      status: "voided",
      cancellationReason: "replaced",
    });

    expect(
      await repo.replaceScheduledAmount({
        lotId: lots.inSale,
        userId: agentId,
        buyerLegalEntityId: orgId,
        maxAmount: "50.00",
      }),
    ).toBeNull();
  });

  it("records when a large maximum was confirmed, on a booking's replacement, and nothing otherwise", async () => {
    const confirmedAt = new Date("2026-12-21T12:00:00.000Z");
    const confirmedOf = async (id: string | undefined) =>
      (
        await db
          .select()
          .from(absenteeBid)
          .where(eq(absenteeBid.id, id ?? ""))
      )[0]?.largeConfirmedAt;
    const large = await repo.replaceScheduledAmount({
      lotId: lots.inSale,
      userId: ownerId,
      buyerLegalEntityId: orgId,
      maxAmount: "56000.00",
      largeConfirmedAt: confirmedAt,
    });
    expect(await confirmedOf(large?.id)).toEqual(confirmedAt);
    const plain = await repo.replaceScheduledAmount({
      lotId: lots.inSale,
      userId: ownerId,
      buyerLegalEntityId: orgId,
      maxAmount: "1200.00",
    });
    expect(await confirmedOf(plain?.id)).toBeNull();
  });

  it("locks a waiting lot on the given connection and returns the row it locked; null once opened", async () => {
    const locked = await db.transaction(async (tx) => repo.lockScheduledLot(lots.inSale, tx));
    expect(locked).toMatchObject({
      id: lots.inSale,
      auctionType: "english",
      currentPrice: "100.00",
      startingPrice: "100.00",
      minBidIncrement: "10.00",
    });
    await db.update(lot).set({ status: "active" }).where(eq(lot.id, lots.inSale));
    try {
      expect(await db.transaction(async (tx) => repo.lockScheduledLot(lots.inSale, tx))).toBeNull();
    } finally {
      await db.update(lot).set({ status: "scheduled" }).where(eq(lot.id, lots.inSale));
    }
  });

  it("does not lock a soft-deleted waiting lot", async () => {
    await db.update(lot).set({ deletedAt: new Date() }).where(eq(lot.id, lots.inSale));
    try {
      expect(await db.transaction(async (tx) => repo.lockScheduledLot(lots.inSale, tx))).toBeNull();
    } finally {
      await db.update(lot).set({ deletedAt: null }).where(eq(lot.id, lots.inSale));
    }
  });

  it("does not replace once the lot has opened", async () => {
    await db.update(lot).set({ status: "active" }).where(eq(lot.id, lots.loose));
    const before = await repo.listScheduledForLot(lots.loose);

    expect(
      await repo.replaceScheduledAmount({
        lotId: lots.loose,
        userId: ownerId,
        buyerLegalEntityId: orgId,
        maxAmount: "100.00",
      }),
    ).toBeNull();

    const after = await repo.listScheduledForLot(lots.loose);
    expect(after.map((r) => [r.id, r.maxAmount])).toEqual(before.map((r) => [r.id, r.maxAmount]));
  });

  describe("maximums awaiting replay on open lots", () => {
    const fiveMinutesAgo = new Date(now.getTime() - 5 * 60_000);
    const cutoff = new Date(now.getTime() - 15 * 60_000);

    afterAll(async () => {
      await db
        .update(lot)
        .set({ status: "scheduled", deletedAt: null })
        .where(eq(lot.id, lots.other));
    });

    it("lists each open lot that holds a waiting maximum once, and no lot that has not opened", async () => {
      await db.update(lot).set({ status: "active" }).where(eq(lot.id, lots.loose));
      const ids = await repo.listActiveLotIdsAwaitingReplay(1000, cutoff);
      expect(ids.filter((id) => id === lots.loose)).toHaveLength(1);
      expect(ids).not.toContain(lots.inSale);
      expect(ids).not.toContain(lots.other);
      expect(await repo.listActiveLotIdsAwaitingReplay(0, cutoff)).toEqual([]);
    });

    it("lists a lot whose only maximum is stuck executing past the cutoff, not a recent one", async () => {
      await db.update(lot).set({ status: "active" }).where(eq(lot.id, lots.other));
      await db.delete(absenteeBid).where(eq(absenteeBid.lotId, lots.other));
      const [stuck] = await db
        .insert(absenteeBid)
        .values({
          lotId: lots.other,
          userId: ownerId,
          buyerLegalEntityId: otherOrgId,
          maxAmount: "400.00",
          status: "executing",
          executingAt: fiveMinutesAgo,
        })
        .returning({ id: absenteeBid.id });

      expect(await repo.listActiveLotIdsAwaitingReplay(1000, cutoff)).not.toContain(lots.other);
      expect(await repo.listActiveLotIdsAwaitingReplay(1000, now)).toContain(lots.other);

      expect(await repo.returnToScheduled(stuck?.id ?? "")).toBe(true);
      expect(await repo.returnToScheduled(stuck?.id ?? "")).toBe(false);
      expect(await repo.listActiveLotIdsAwaitingReplay(1000, cutoff)).toContain(lots.other);
    });

    it("leaves out a lot that was deleted", async () => {
      await db.update(lot).set({ deletedAt: now }).where(eq(lot.id, lots.other));
      expect(await repo.listActiveLotIdsAwaitingReplay(1000, now)).not.toContain(lots.other);
    });
  });

  describe("settling a maximum", () => {
    const statusOf = async (id: string) =>
      (await db.select().from(absenteeBid).where(eq(absenteeBid.id, id)))[0]?.status;
    const book = async () => {
      const row = await repo.insertScheduled({
        lotId: lots.settled,
        userId: agentId,
        buyerLegalEntityId: orgId,
        maxAmount: "250.00",
      });
      if (!row) throw new Error("expected the maximum to be booked");
      return row.id;
    };

    it("books a maximum with the time its large amount was confirmed", async () => {
      const confirmedAt = new Date("2026-12-21T12:00:00.000Z");
      const row = await repo.insertScheduled({
        lotId: lots.settled,
        userId: ownerId,
        buyerLegalEntityId: orgId,
        maxAmount: "56000.00",
        largeConfirmedAt: confirmedAt,
      });
      const [stored] = await db
        .select()
        .from(absenteeBid)
        .where(eq(absenteeBid.id, row?.id ?? ""));
      expect(stored?.largeConfirmedAt).toEqual(confirmedAt);
      expect(await statusOf(row?.id ?? "")).toBe("scheduled");
      await repo.markVoided(row?.id ?? "", "test");
    });

    it("loses a waiting maximum and one being bid", async () => {
      const waiting = await book();
      await repo.markLost(waiting, "outbid");
      expect(await statusOf(waiting)).toBe("lost");

      const bidding = await book();
      expect(await repo.claimExecuting(bidding, new Date())).toBe(true);
      await repo.markLost(bidding, "executing_lease_expired");
      expect(await statusOf(bidding)).toBe("lost");
    });

    it("keeps a claimed maximum executed when a replay that has not claimed it settles it lost", async () => {
      const id = await book();
      expect(await repo.claimExecuting(id, new Date())).toBe(true);
      const [placed] = await db
        .insert(bidTable)
        .values({
          lotId: lots.settled,
          bidderId: agentId,
          buyerLegalEntityId: orgId,
          amount: "250.00",
        })
        .returning({ id: bidTable.id });
      if (!placed) throw new Error("expected the bid to be placed");

      await repo.markLost(id, undefined, ["scheduled"]);
      await repo.markExecuted(id, placed.id);

      const [row] = await db.select().from(absenteeBid).where(eq(absenteeBid.id, id));
      expect(row?.status).toBe("executed");
      expect(row?.executedBidId).toBe(placed.id);
    });

    it("keeps a maximum that is already settled as it was", async () => {
      const voided = await book();
      await repo.markVoided(voided, "account_suspended");
      await repo.markLost(voided, "outbid");
      expect(await statusOf(voided)).toBe("voided");

      const lost = await book();
      await repo.markLost(lost, "outbid");
      await repo.markVoided(lost, "account_suspended");
      expect(await statusOf(lost)).toBe("lost");
    });
  });

  it("leaves a maximum out of every list once it is no longer scheduled", async () => {
    const [row] = await repo.listScheduledForLot(lots.other);
    if (!row) throw new Error("expected a waiting maximum");
    await repo.markVoided(row.id, "account_suspended");

    expect(await repo.listScheduledForBuyerAccount(orgId, agentId, 10)).toEqual([]);
    expect(await repo.listScheduledForBidder(agentId, 10)).toEqual([]);
    expect(await repo.countScheduledForSale(saleId)).toBe(1);
    expect(
      await repo.replaceScheduledAmount({
        lotId: lots.other,
        userId: agentId,
        buyerLegalEntityId: orgId,
        maxAmount: "400.00",
      }),
    ).toBeNull();
  });
});
