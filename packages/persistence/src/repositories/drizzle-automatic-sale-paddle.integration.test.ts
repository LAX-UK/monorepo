import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import {
  bidIdentityDirectory,
  domainEvent,
  legalEntity,
  legalEntityMember,
  sale,
  salePaddle,
  saleRegistration,
  user,
} from "@auction/db/schema";
import { and, asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DrizzleAutomaticSalePaddleWriter } from "./drizzle-automatic-sale-paddle.writer.js";
import { DrizzleLotSoftDeleteGuardReader } from "./drizzle-lot-soft-delete-guard.reader.js";
import { DrizzleSalePaddleStandingReader } from "./drizzle-sale-paddle-standing.reader.js";
import { createSalePaddleAllocator } from "./drizzle-sale-paddle.ledger.js";
import { DrizzleSaleRegistrationRepository } from "./drizzle-sale-registration.repository.js";
import { DrizzleSaleSoftDeleteGuardReader } from "./drizzle-sale-soft-delete-guard.reader.js";
import { DrizzleAccountRegistrationsReader } from "./drizzle-workspace-buying.readers.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("automatic sale paddles (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const allocator = createSalePaddleAllocator();
  const writer = new DrizzleAutomaticSalePaddleWriter(db, allocator);
  const standing = new DrizzleSalePaddleStandingReader(db);
  const staff = `auto-paddle-staff-${randomUUID()}`;
  const entityId = randomUUID();
  const now = new Date();
  const hour = 3_600_000;
  const saleIds: string[] = [];
  /** Generous: these tests prove the serialisation, not the bound (see the lock-wait test). */
  const patient = {
    lockTimeoutMs: 10_000,
    statementTimeoutMs: 20_000,
  };

  async function newSale(over: Partial<typeof sale.$inferInsert> = {}): Promise<string> {
    const saleId = randomUUID();
    await db.insert(sale).values({
      id: saleId,
      title: "Automatic paddle sale",
      startTime: new Date(now.getTime() - hour),
      endTime: new Date(now.getTime() + 24 * hour),
      createdByLegalEntityId: entityId,
      deliveryMode: "online",
      status: "active",
      ...over,
    });
    saleIds.push(saleId);
    return saleId;
  }

  async function newBidder(role: "admin" | "buyer_agent" = "admin"): Promise<string> {
    const id = `auto-paddle-bidder-${randomUUID()}`;
    await db.insert(user).values({
      id,
      name: id,
      email: `${id}@integration.test`,
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    });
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
    return id;
  }

  const ensure = (saleId: string, userId: string) =>
    writer.ensure({ saleId, userId, buyerLegalEntityId: entityId }, patient);

  /** What the bidder's next bid does: asks again until a paddle is theirs (a busy sale says "later"). */
  async function ensureUntilHeld(saleId: string, userId: string): Promise<number> {
    for (let attempt = 0; attempt < 200; attempt++) {
      const outcome = await ensure(saleId, userId);
      if (outcome.outcome === "assigned") return outcome.paddleNumber;
      if (outcome.reason !== "sale_busy") break;
    }
    const [row] = await db
      .select({ paddleNumber: saleRegistration.paddleNumber })
      .from(saleRegistration)
      .where(and(eq(saleRegistration.saleId, saleId), eq(saleRegistration.userId, userId)));
    return row?.paddleNumber ?? -1;
  }

  const registrationsOf = (saleId: string) =>
    db.select().from(saleRegistration).where(eq(saleRegistration.saleId, saleId));

  const ledgerOf = (saleId: string) =>
    db
      .select()
      .from(salePaddle)
      .where(eq(salePaddle.saleId, saleId))
      .orderBy(asc(salePaddle.paddleNumber));

  beforeAll(async () => {
    await db.insert(user).values({
      id: staff,
      name: staff,
      email: `${staff}@integration.test`,
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(legalEntity).values({
      id: entityId,
      displayName: "Automatic paddle org",
      kind: "organisation",
      subkind: "gallery",
      createdByUserId: staff,
      status: "approved",
    });
  });

  afterAll(async () => {
    for (const id of saleIds) await db.delete(sale).where(eq(sale.id, id));
  });

  it("makes an approved automatic registration with a paddle, never checked in and with no limit", async () => {
    const saleId = await newSale();
    const userId = await newBidder();

    const outcome = await ensure(saleId, userId);

    expect(outcome).toMatchObject({
      outcome: "assigned",
      paddleNumber: 100,
      registrationCreated: true,
    });
    const [row] = await registrationsOf(saleId);
    expect(row).toMatchObject({
      userId,
      status: "approved",
      origin: "automatic",
      paddleNumber: 100,
      checkedInAt: null,
      bidLimit: null,
      decidedByUserId: null,
    });
    expect((await ledgerOf(saleId)).map((r) => [r.paddleNumber, r.registrationId])).toEqual([
      [100, row?.id],
    ]);
  });

  it("is idempotent: asking again changes nothing", async () => {
    const saleId = await newSale();
    const userId = await newBidder();
    await ensure(saleId, userId);

    const again = await ensure(saleId, userId);

    expect(again).toEqual({ outcome: "skipped", reason: "already_assigned" });
    expect(await registrationsOf(saleId)).toHaveLength(1);
    expect(await ledgerOf(saleId)).toHaveLength(1);
  });

  it("gives one row and one paddle to 20 simultaneous first bids from one bidder", async () => {
    const saleId = await newSale();
    const userId = await newBidder();

    const outcomes = await Promise.all(Array.from({ length: 20 }, () => ensure(saleId, userId)));

    expect(outcomes.filter((o) => o.outcome === "assigned")).toHaveLength(1);
    expect(outcomes.filter((o) => o.outcome === "skipped")).toHaveLength(19);
    expect(await registrationsOf(saleId)).toHaveLength(1);
    expect(await ledgerOf(saleId)).toHaveLength(1);
  }, 60_000);

  it("gives distinct paddles to bidders arriving together, counting up from 100", async () => {
    const saleId = await newSale();
    const users = await Promise.all(Array.from({ length: 20 }, () => newBidder()));

    const numbers = await Promise.all(users.map((id) => ensureUntilHeld(saleId, id)));

    expect([...numbers].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 20 }, (_, i) => 100 + i),
    );
    expect(await ledgerOf(saleId)).toHaveLength(20);
  }, 60_000);

  it("gives a paddle to an automatic row that has none", async () => {
    const saleId = await newSale();
    const userId = await newBidder();
    await db.insert(saleRegistration).values({
      saleId,
      userId,
      buyerLegalEntityId: entityId,
      status: "approved",
      origin: "automatic",
    });

    const outcome = await ensure(saleId, userId);

    expect(outcome).toMatchObject({ outcome: "assigned", registrationCreated: false });
    expect(await registrationsOf(saleId)).toHaveLength(1);
  });

  it.each(["pending", "rejected", "withdrawn"] as const)(
    "never touches a %s registration",
    async (status) => {
      const saleId = await newSale();
      const userId = await newBidder();
      await db
        .insert(saleRegistration)
        .values({ saleId, userId, buyerLegalEntityId: entityId, status });

      const outcome = await ensure(saleId, userId);

      expect(outcome).toEqual({ outcome: "skipped", reason: "registration_decided" });
      const [row] = await registrationsOf(saleId);
      expect(row).toMatchObject({ status, origin: "requested", paddleNumber: null });
      expect(await ledgerOf(saleId)).toHaveLength(0);
    },
  );

  it("leaves a desk check-in's registration and number as they are", async () => {
    const saleId = await newSale();
    const userId = await newBidder();
    await db.insert(saleRegistration).values({
      saleId,
      userId,
      buyerLegalEntityId: entityId,
      status: "approved",
      origin: "desk",
      paddleNumber: 150,
      checkedInAt: now,
    });

    const outcome = await ensure(saleId, userId);

    expect(outcome.outcome).toBe("skipped");
    const [row] = await registrationsOf(saleId);
    expect(row).toMatchObject({ origin: "desk", paddleNumber: 150 });
    expect(row?.checkedInAt).not.toBeNull();
  });

  it("writes the record in the same transaction: a failing record leaves no row and no paddle", async () => {
    const saleId = await newSale();
    const userId = await newBidder();

    await expect(
      writer.ensure({ saleId, userId, buyerLegalEntityId: entityId }, patient, async () => {
        throw new Error("record failed");
      }),
    ).rejects.toThrow("record failed");

    expect(await registrationsOf(saleId)).toHaveLength(0);
    expect(await ledgerOf(saleId)).toHaveLength(0);
  });

  it("hands the transaction to the record, so its event commits with the paddle", async () => {
    const saleId = await newSale();
    const userId = await newBidder();
    const aggregateId = randomUUID();

    await writer.ensure({ saleId, userId, buyerLegalEntityId: entityId }, patient, async (tx) => {
      await tx.insert(domainEvent).values({
        aggregateType: "sale_registration",
        aggregateId,
        eventType: "sale_registration.paddle_assigned",
        producer: "integration-test",
        payload: { saleId },
      });
    });

    const events = await db
      .select({ id: domainEvent.id })
      .from(domainEvent)
      .where(and(eq(domainEvent.aggregateId, aggregateId)));
    expect(events).toHaveLength(1);
    await db.delete(domainEvent).where(eq(domainEvent.aggregateId, aggregateId));
  });

  it("never waits for the sale's lock: busy means skipped, nothing written, and a later ask succeeds", async () => {
    const saleId = await newSale();
    const userId = await newBidder();
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let taken: () => void = () => {};
    const lockTaken = new Promise<void>((resolve) => {
      taken = resolve;
    });
    const holder = db.transaction(async (tx) => {
      await allocator.lockSale(tx, saleId);
      taken();
      await held;
    });
    await lockTaken;

    const started = Date.now();
    const busy = await writer.ensure(
      { saleId, userId, buyerLegalEntityId: entityId },
      { lockTimeoutMs: 150, statementTimeoutMs: 1_000 },
    );
    const waited = Date.now() - started;

    expect(busy).toEqual({ outcome: "skipped", reason: "sale_busy" });
    expect(waited).toBeLessThan(1_000);
    expect(await registrationsOf(saleId)).toHaveLength(0);
    expect(await ledgerOf(saleId)).toHaveLength(0);

    release();
    await holder;
    expect((await ensure(saleId, userId)).outcome).toBe("assigned");
  }, 30_000);

  it("leaves other sales alone while one sale is busy", async () => {
    const busySaleId = await newSale();
    const otherSaleId = await newSale();
    const userId = await newBidder();
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let taken: () => void = () => {};
    const lockTaken = new Promise<void>((resolve) => {
      taken = resolve;
    });
    const holder = db.transaction(async (tx) => {
      await allocator.lockSale(tx, busySaleId);
      taken();
      await held;
    });
    await lockTaken;

    const outcome = await ensure(otherSaleId, userId);

    release();
    await holder;
    expect(outcome.outcome).toBe("assigned");
  }, 30_000);

  describe("Account › Sales and asking to register", () => {
    const accountSales = new DrizzleAccountRegistrationsReader(db);
    const registrations = new DrizzleSaleRegistrationRepository(db);
    const listFor = (userId: string) =>
      accountSales.list({ legalEntityId: entityId, memberUserId: userId });

    it("leaves a registration made for an online bidder out of the list", async () => {
      const saleId = await newSale();
      const userId = await newBidder();
      await ensure(saleId, userId);

      expect(await listFor(userId)).toEqual([]);
    });

    it("shows it as a pending request, with the paddle kept, once the bidder asks to register", async () => {
      const saleId = await newSale();
      const userId = await newBidder();
      await ensure(saleId, userId);
      const [row] = await registrationsOf(saleId);

      await registrations.reactivateToPending(row?.id ?? "", null);

      const [after] = await registrationsOf(saleId);
      expect(after).toMatchObject({
        status: "pending",
        origin: "requested",
        paddleNumber: 100,
        decidedAt: null,
        decidedByUserId: null,
      });
      const listed = await listFor(userId);
      expect(listed.map((r) => [r.saleId, r.status, r.paddleNumber])).toEqual([
        [saleId, "pending", 100],
      ]);
    });
  });

  describe("reopening a registration", () => {
    const registrations = new DrizzleSaleRegistrationRepository(db);

    it("keeps a desk row a desk row, with the arrival it recorded", async () => {
      const saleId = await newSale();
      const userId = await newBidder();
      const arrived = new Date();
      const [row] = await db
        .insert(saleRegistration)
        .values({
          saleId,
          userId,
          buyerLegalEntityId: entityId,
          status: "withdrawn",
          origin: "desk",
          paddleNumber: 150,
          checkedInAt: arrived,
        })
        .returning({ id: saleRegistration.id });

      await registrations.reactivateToPending(row?.id ?? "", null);

      const [after] = await registrationsOf(saleId);
      expect(after).toMatchObject({ status: "pending", origin: "desk", paddleNumber: 150 });
      expect(after?.checkedInAt).not.toBeNull();
    });

    it("clears the arrival an automatic row never recorded, and makes it a request", async () => {
      const saleId = await newSale();
      const userId = await newBidder();
      await ensure(saleId, userId);
      await db
        .update(saleRegistration)
        .set({ checkedInAt: new Date() })
        .where(eq(saleRegistration.saleId, saleId));
      const [row] = await registrationsOf(saleId);

      await registrations.reactivateToPending(row?.id ?? "", null);

      const [after] = await registrationsOf(saleId);
      expect(after).toMatchObject({ status: "pending", origin: "requested", paddleNumber: 100 });
      expect(after?.checkedInAt).toBeNull();
    });
  });

  describe("delete guards", () => {
    const lotGuards = new DrizzleLotSoftDeleteGuardReader(db);
    const saleGuards = new DrizzleSaleSoftDeleteGuardReader(db);

    it("do not count the registrations made for online bidders as approved bidders", async () => {
      const saleId = await newSale();
      const userId = await newBidder();
      await ensure(saleId, userId);

      expect((await saleGuards.countGuardsForSale(saleId)).approvedRegistrationCount).toBe(0);
      expect(
        (await lotGuards.countGuardsForLot(randomUUID(), saleId)).approvedRegistrationCount,
      ).toBe(0);
      expect(
        (await saleGuards.countGuardsForSales([saleId])).get(saleId)?.approvedRegistrationCount ??
          0,
      ).toBe(0);
      const lotId = randomUUID();
      expect(
        (await lotGuards.countGuardsForLots([{ lotId, saleId }])).get(lotId)
          ?.approvedRegistrationCount,
      ).toBe(0);
    });

    it("still count a registration staff approved or the desk made", async () => {
      const saleId = await newSale();
      const userId = await newBidder();
      await db.insert(saleRegistration).values({
        saleId,
        userId,
        buyerLegalEntityId: entityId,
        status: "approved",
        origin: "requested",
      });

      expect((await saleGuards.countGuardsForSale(saleId)).approvedRegistrationCount).toBe(1);
      expect(
        (await lotGuards.countGuardsForLot(randomUUID(), saleId)).approvedRegistrationCount,
      ).toBe(1);
    });
  });

  describe("standing reader", () => {
    it("reads the sale, the member's role and the registration in one go", async () => {
      const saleId = await newSale({ deliveryMode: "hybrid", status: "scheduled" });
      const userId = await newBidder("buyer_agent");

      const before = await standing.find({ saleId }, { userId, buyerLegalEntityId: entityId });
      expect(before).toEqual({
        saleId,
        saleStatus: "scheduled",
        deliveryMode: "hybrid",
        memberRole: "buyer_agent",
        registration: null,
      });

      await db.insert(saleRegistration).values({
        saleId,
        userId,
        buyerLegalEntityId: entityId,
        status: "approved",
        origin: "desk",
        paddleNumber: 120,
      });
      const after = await standing.find({ saleId }, { userId, buyerLegalEntityId: entityId });
      expect(after?.registration).toEqual({
        status: "approved",
        origin: "desk",
        paddleNumber: 120,
      });
    });

    it("has no role for someone who is not a member of the entity", async () => {
      const saleId = await newSale();
      const read = await standing.find(
        { saleId },
        { userId: `not-a-member-${randomUUID()}`, buyerLegalEntityId: entityId },
      );
      expect(read?.memberRole).toBeNull();
    });

    it("finds nothing for an unknown sale or a lot that does not exist", async () => {
      const buyer = { userId: "nobody", buyerLegalEntityId: entityId };
      expect(await standing.find({ saleId: randomUUID() }, buyer)).toBeNull();
      expect(await standing.find({ lotId: randomUUID() }, buyer)).toBeNull();
    });
  });
});
