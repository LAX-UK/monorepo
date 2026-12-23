import { randomUUID } from "node:crypto";
import { resolvePaddleEndings } from "@auction/bidding-runtime";
import { createDb } from "@auction/db";
import {
  absenteeBid,
  bid,
  bidIdentityDirectory,
  domainEvent,
  legalEntity,
  legalEntityMember,
  lot,
  sale,
  salePaddle,
  saleRegistration,
} from "@auction/db/schema";
import { DrizzleBidderPaddleReader } from "@auction/persistence/repositories";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSalePaddleBackfill } from "../container/create-sale-paddle-backfill.js";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../testing/identity-user-fixtures.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const hour = 3_600_000;

describe.skipIf(!HAS_DB)("sale paddle backfill (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const run = randomUUID().slice(0, 8);
  const now = new Date();
  const at = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * hour);
  const entityId = randomUUID();
  const staffId = `pbf-staff-${run}`;
  const userIds: string[] = [staffId];
  const saleIds: string[] = [];
  const log = { info: () => undefined, warn: () => undefined };
  const backfill = createSalePaddleBackfill(db, log);

  async function newUser(label: string, role: "admin" | "buyer_agent" = "admin"): Promise<string> {
    const id = `pbf-${label}-${run}`;
    await seedIdentityUserFixtures(db, [{ id, name: id, email: `${id}@integration.test` }]);
    // The bidder's profile, which remembers their paddle number, is made from the identity directory.
    await db.insert(bidIdentityDirectory).values({
      subjectId: id,
      email: `${id}@integration.test`,
      name: id,
      emailVerified: true,
      identityCreatedAt: now,
    });
    await db
      .insert(legalEntityMember)
      .values({ legalEntityId: entityId, userId: id, role, acceptedAt: now });
    userIds.push(id);
    return id;
  }

  async function newSale(status: "active" | "ended"): Promise<{ saleId: string; lotId: string }> {
    const saleId = randomUUID();
    await db.insert(sale).values({
      id: saleId,
      title: `Backfill sale ${run}`,
      startTime: at(48),
      endTime: new Date(now.getTime() + 24 * hour),
      createdByLegalEntityId: entityId,
      deliveryMode: "online",
      status,
    });
    saleIds.push(saleId);
    const lotId = randomUUID();
    await db.insert(lot).values({
      id: lotId,
      saleId,
      title: "Work",
      images: [],
      auctionType: "english",
      startingPrice: "10.00",
      currentPrice: "10.00",
      minBidIncrement: "10.00",
      startTime: at(48),
      endTime: new Date(now.getTime() + 24 * hour),
      status: "active",
      sellerLegalEntityId: entityId,
    });
    return { saleId, lotId };
  }

  const placedBy = (userId: string) =>
    ({ bidderId: userId, buyerLegalEntityId: entityId }) as Parameters<
      typeof resolvePaddleEndings
    >[2][number];

  const bidBy = (lotId: string, userId: string, hoursAgo: number, amount: string) =>
    db
      .insert(bid)
      .values({
        lotId,
        bidderId: userId,
        buyerLegalEntityId: entityId,
        amount,
        createdAt: at(hoursAgo),
      })
      .returning({ id: bid.id });

  async function approvedRegistration(saleId: string, userId: string, decidedHoursAgo: number) {
    const [row] = await db
      .insert(saleRegistration)
      .values({
        saleId,
        userId,
        buyerLegalEntityId: entityId,
        status: "approved",
        origin: "requested",
        requestedAt: at(decidedHoursAgo + 1),
        decidedAt: at(decidedHoursAgo),
      })
      .returning({ id: saleRegistration.id });
    return row?.id as string;
  }

  const registrationsOf = (saleId: string) =>
    db.select().from(saleRegistration).where(eq(saleRegistration.saleId, saleId));
  const ledgerOf = (saleId: string) =>
    db
      .select()
      .from(salePaddle)
      .where(eq(salePaddle.saleId, saleId))
      .orderBy(asc(salePaddle.paddleNumber));
  const paddleOf = async (saleId: string, userId: string) =>
    (await registrationsOf(saleId)).find((row) => row.userId === userId)?.paddleNumber ?? null;

  beforeAll(async () => {
    await seedIdentityUserFixtures(db, [
      { id: staffId, name: staffId, email: `${staffId}@integration.test` },
    ]);
    await db.insert(legalEntity).values({
      id: entityId,
      displayName: `Backfill org ${run}`,
      kind: "organisation",
      subkind: "gallery",
      createdByUserId: staffId,
      status: "approved",
    });
  });

  afterAll(async () => {
    for (const id of saleIds) {
      const lots = await db.select({ id: lot.id }).from(lot).where(eq(lot.saleId, id));
      const lotIds = lots.map((row) => row.id);
      if (lotIds.length > 0) {
        await db.delete(absenteeBid).where(inArray(absenteeBid.lotId, lotIds));
        await db.delete(bid).where(inArray(bid.lotId, lotIds));
        await db.delete(lot).where(inArray(lot.id, lotIds));
      }
      await db.delete(sale).where(eq(sale.id, id));
    }
    await db.delete(legalEntityMember).where(eq(legalEntityMember.legalEntityId, entityId));
    await db.delete(legalEntity).where(eq(legalEntity.id, entityId));
    await db.delete(bidIdentityDirectory).where(inArray(bidIdentityDirectory.subjectId, userIds));
    await deleteIdentityUserFixtures(db, userIds);
  });

  it("assigns approved registrations first, then past bidders, once, and the history shows endings", async () => {
    const { saleId, lotId } = await newSale("active");
    const closed = await newSale("ended");

    const decidedLate = await newUser("decided-late");
    const decidedEarly = await newUser("decided-early");
    const firstOnline = await newUser("first-online");
    const secondOnline = await newUser("second-online");
    const absentee = await newUser("absentee");
    const agent = await newUser("agent", "buyer_agent");
    const closedBidder = await newUser("closed-bidder");

    await approvedRegistration(saleId, decidedLate, 3);
    const earlyReg = await approvedRegistration(saleId, decidedEarly, 5);
    await bidBy(lotId, secondOnline, 2, "20.00");
    await bidBy(lotId, firstOnline, 4, "30.00");
    await bidBy(lotId, secondOnline, 1.5, "40.00");
    await bidBy(lotId, agent, 6, "50.00");
    await db.insert(absenteeBid).values({
      lotId,
      userId: absentee,
      buyerLegalEntityId: entityId,
      maxAmount: "100.00",
      placedAt: at(0.5),
    });
    await bidBy(closed.lotId, closedBidder, 3, "20.00");

    // Dry run: the report says what would happen, and nothing is written.
    const dry = await backfill.run({ apply: false, saleId });
    expect(dry.dryRun).toBe(true);
    expect(dry.sales).toHaveLength(1);
    expect(dry.sales[0]?.approved).toMatchObject({ found: 2, assigned: 2, failed: 0, skipped: {} });
    expect(dry.sales[0]?.committed).toMatchObject({
      found: 4,
      assigned: 3,
      failed: 0,
      skipped: { registration_required: 1 },
    });
    expect((await registrationsOf(saleId)).filter((row) => row.paddleNumber != null)).toEqual([]);
    expect(await ledgerOf(saleId)).toEqual([]);
    expect((await registrationsOf(saleId)).map((row) => row.userId)).not.toContain(firstOnline);

    // Real run: approved registrations by decision time, then bidders by first commitment.
    const first = await backfill.run({ apply: true, saleId });
    expect(first.dryRun).toBe(false);
    expect(first.sales[0]?.approved).toMatchObject({ found: 2, assigned: 2 });
    expect(first.sales[0]?.committed).toMatchObject({ found: 4, assigned: 3 });
    expect(await paddleOf(saleId, decidedEarly)).toBe(100);
    expect(await paddleOf(saleId, decidedLate)).toBe(101);
    expect(await paddleOf(saleId, firstOnline)).toBe(102);
    expect(await paddleOf(saleId, secondOnline)).toBe(103);
    expect(await paddleOf(saleId, absentee)).toBe(104);
    expect(await paddleOf(saleId, agent)).toBeNull();
    expect((await ledgerOf(saleId)).map((row) => row.paddleNumber)).toEqual([
      100, 101, 102, 103, 104,
    ]);

    // The new rows are automatic: approved, no limit, never checked in.
    const online = (await registrationsOf(saleId)).find((row) => row.userId === firstOnline);
    expect(online).toMatchObject({
      status: "approved",
      origin: "automatic",
      bidLimit: null,
      checkedInAt: null,
    });
    // The approved registrations were not changed apart from the number.
    const early = (await registrationsOf(saleId)).find((row) => row.id === earlyReg);
    expect(early).toMatchObject({ status: "approved", origin: "requested", checkedInAt: null });

    const events = await db
      .select({ payload: domainEvent.payload })
      .from(domainEvent)
      .where(
        and(
          eq(domainEvent.eventType, "sale_registration.paddle_assigned"),
          inArray(
            domainEvent.aggregateId,
            (await registrationsOf(saleId)).map((row) => row.id),
          ),
        ),
      );
    expect(events).toHaveLength(5);
    expect(events.every((row) => (row.payload as { trigger: string }).trigger === "backfill")).toBe(
      true,
    );

    // A second run gives nothing: the buyer agent still needs a registration, and is listed.
    const second = await backfill.run({ apply: true, saleId });
    expect(second.sales[0]?.approved).toMatchObject({ found: 0, assigned: 0 });
    expect(second.sales[0]?.committed).toMatchObject({
      found: 1,
      assigned: 0,
      skipped: { registration_required: 1 },
    });
    expect((await ledgerOf(saleId)).map((row) => row.paddleNumber)).toEqual([
      100, 101, 102, 103, 104,
    ]);

    // Past bids now read their paddle endings at read time.
    const bids = [secondOnline, agent].map(placedBy);
    const endings = await resolvePaddleEndings(new DrizzleBidderPaddleReader(db), saleId, bids);
    expect(endings.forBid(placedBy(secondOnline))).toBe("03");
    expect(endings.forBid(placedBy(agent))).toBeNull();

    // Closed sales are never touched, even when asked for by id.
    const closedRun = await backfill.run({ apply: true, saleId: closed.saleId });
    expect(closedRun.sales[0]).toMatchObject({
      saleSkipped: "sale_not_open",
      approved: { found: 0 },
      committed: { found: 0 },
    });
    expect(await registrationsOf(closed.saleId)).toEqual([]);
  });

  it("leaves a sale alone when its paddle lock is held, and finishes on the next run", async () => {
    const { saleId, lotId } = await newSale("active");
    const bidder = await newUser("busy-bidder");
    await bidBy(lotId, bidder, 1, "20.00");
    const slow = createSalePaddleBackfill(db, log);

    // Another writer holds the sale's paddle lock for the whole first run.
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const holder = db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`sale_paddle:${saleId}`}))`);
      await held;
    });
    // Give the holder time to take the lock before the job starts.
    await new Promise((resolve) => setTimeout(resolve, 200));

    const busy = await slow.run({ apply: true, saleId });
    release();
    await holder;
    expect(busy.sales[0]?.committed).toMatchObject({
      found: 1,
      assigned: 0,
      skipped: { sale_busy: 1 },
    });
    expect(await paddleOf(saleId, bidder)).toBeNull();

    const next = await slow.run({ apply: true, saleId });
    expect(next.sales[0]?.committed).toMatchObject({ found: 1, assigned: 1 });
    expect(await paddleOf(saleId, bidder)).toBe(100);
  }, 30_000);
});
