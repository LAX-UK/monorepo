import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import {
  bidIdentityDirectory,
  bidUserProfile,
  legalEntity,
  sale,
  salePaddle,
  saleRegistration,
  user,
} from "@auction/db/schema";
import { asc, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  SalePaddleExhaustedError,
  SalePaddleTakenError,
} from "../interfaces/sale-paddle-allocator.js";
import { DrizzlePaddleRepository } from "./drizzle-paddle.repository.js";
import { createSalePaddleAllocator } from "./drizzle-sale-paddle.ledger.js";
import { DrizzleSaleRegistrationRepository } from "./drizzle-sale-registration.repository.js";
import { DrizzleSaleroomCheckInRepository } from "./drizzle-saleroom-check-in.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("sale paddle allocator and ledger (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const allocator = createSalePaddleAllocator();
  const paddles = new DrizzlePaddleRepository(db, allocator);
  const checkIns = new DrizzleSaleroomCheckInRepository(db, allocator);
  const staff = `paddle-staff-${randomUUID()}`;
  const entityId = randomUUID();
  const now = new Date();
  const hour = 3_600_000;
  const saleIds: string[] = [];
  const userIds: string[] = [staff];

  async function newSale(): Promise<string> {
    const saleId = randomUUID();
    await db.insert(sale).values({
      id: saleId,
      title: "Paddle sale",
      startTime: new Date(now.getTime() - hour),
      endTime: new Date(now.getTime() + 24 * hour),
      createdByLegalEntityId: entityId,
    });
    saleIds.push(saleId);
    return saleId;
  }

  async function newBidder(preferred?: number): Promise<string> {
    const id = `paddle-bidder-${randomUUID()}`;
    userIds.push(id);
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
    if (preferred != null) {
      await db
        .insert(bidUserProfile)
        .values({ userId: id, createdAt: now, updatedAt: now, preferredPaddleNumber: preferred })
        .onConflictDoUpdate({
          target: bidUserProfile.userId,
          set: { preferredPaddleNumber: preferred },
        });
    }
    return id;
  }

  async function approvedRegistration(
    saleId: string,
    userId: string,
    paddleNumber: number | null = null,
  ): Promise<string> {
    const [row] = await db
      .insert(saleRegistration)
      .values({
        saleId,
        userId,
        buyerLegalEntityId: entityId,
        status: "approved",
        paddleNumber,
      })
      .returning({ id: saleRegistration.id });
    return row?.id as string;
  }

  const allocate = (saleId: string, registrationId: string, requested?: number) =>
    db.transaction((tx) => allocator.allocate(tx, { saleId, registrationId, requested }));

  const clearPaddle = (registrationId: string) =>
    db.transaction((tx) => allocator.clear(tx, registrationId));

  /** The row versions of the sale ledger: created and locked-by transaction ids change when a row is written or row-locked. */
  const ledgerVersions = (saleId: string) =>
    db
      .execute(
        sql`select paddle_number, xmin::text as created, xmax::text as locked from sale_paddle
             where sale_id = ${saleId} order by paddle_number`,
      )
      .then((result) => (result as unknown as { rows: unknown[] }).rows);

  const ledgerOf = (saleId: string) =>
    db
      .select()
      .from(salePaddle)
      .where(eq(salePaddle.saleId, saleId))
      .orderBy(asc(salePaddle.paddleNumber));

  const registrationOf = (id: string) =>
    db
      .select()
      .from(saleRegistration)
      .where(eq(saleRegistration.id, id))
      .then((rows) => rows[0]);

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
      displayName: "Paddle org",
      kind: "organisation",
      subkind: "gallery",
      createdByUserId: staff,
      status: "approved",
    });
  });

  afterAll(async () => {
    for (const id of saleIds) await db.delete(sale).where(eq(sale.id, id));
  });

  it("gives 20 simultaneous registrations 20 different numbers, counting up from 100", async () => {
    const saleId = await newSale();
    const registrations = await Promise.all(
      Array.from({ length: 20 }, async () => approvedRegistration(saleId, await newBidder())),
    );

    const results = await Promise.all(registrations.map((id) => allocate(saleId, id)));

    expect(results.map((r) => r.paddleNumber).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 20 }, (_, i) => 100 + i),
    );
    expect(results.every((r) => r.outcome === "assigned")).toBe(true);
    const ledger = await ledgerOf(saleId);
    expect(ledger.map((r) => r.paddleNumber)).toEqual(
      Array.from({ length: 20 }, (_, i) => 100 + i),
    );
    for (const id of registrations) {
      const registration = await registrationOf(id);
      expect(ledger.find((r) => r.registrationId === id)?.paddleNumber).toBe(
        registration?.paddleNumber,
      );
    }
  }, 60_000);

  it("lets exactly one of two simultaneous requests for the same number have it", async () => {
    const saleId = await newSale();
    const first = await approvedRegistration(saleId, await newBidder());
    const second = await approvedRegistration(saleId, await newBidder());

    const settled = await Promise.allSettled([
      allocate(saleId, first, 250),
      allocate(saleId, second, 250),
    ]);

    expect(settled.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const refused = settled.find((r) => r.status === "rejected");
    expect(refused?.status === "rejected" && refused.reason).toBeInstanceOf(SalePaddleTakenError);
    expect((await ledgerOf(saleId)).map((r) => r.paddleNumber)).toEqual([250]);
  });

  it("never gives a number held earlier to anyone else in the sale, even after it is cleared", async () => {
    const saleId = await newSale();
    const a = await approvedRegistration(saleId, await newBidder());
    const b = await approvedRegistration(saleId, await newBidder());

    expect((await allocate(saleId, a)).paddleNumber).toBe(100);
    await db.transaction((tx) => allocator.clear(tx, a));

    expect((await registrationOf(a))?.paddleNumber).toBeNull();
    expect((await ledgerOf(saleId))[0]).toMatchObject({
      paddleNumber: 100,
      registrationId: a,
      releasedReason: "cleared",
    });
    expect((await allocate(saleId, b)).paddleNumber).toBe(101);
    await expect(allocate(saleId, b, 100)).rejects.toBeInstanceOf(SalePaddleTakenError);
    // The bidder who held it can have it back: it is their number and nobody else has had it.
    expect(await allocate(saleId, a)).toEqual({ paddleNumber: 100, outcome: "assigned" });
  });

  it("keeps a held number, swaps on request, and remembers the last one as the bidder's own", async () => {
    const saleId = await newSale();
    const userId = await newBidder();
    const a = await approvedRegistration(saleId, userId);

    expect(await allocate(saleId, a)).toEqual({ paddleNumber: 100, outcome: "assigned" });
    expect(await allocate(saleId, a)).toEqual({ paddleNumber: 100, outcome: "kept" });
    expect(await allocate(saleId, a, 180)).toEqual({ paddleNumber: 180, outcome: "changed" });

    const ledger = await ledgerOf(saleId);
    expect(ledger.map((r) => [r.paddleNumber, r.releasedReason])).toEqual([
      [100, "changed"],
      [180, null],
    ]);
    const [profile] = await db
      .select({ preferred: bidUserProfile.preferredPaddleNumber })
      .from(bidUserProfile)
      .where(eq(bidUserProfile.userId, userId));
    expect(profile?.preferred).toBe(180);
  });

  it("gives a bidder their last number in a later sale when it is free there", async () => {
    const userId = await newBidder();
    const first = await newSale();
    const regFirst = await approvedRegistration(first, userId);
    await allocate(first, await approvedRegistration(first, await newBidder()));
    await allocate(first, regFirst, 142);

    const second = await newSale();
    const regSecond = await approvedRegistration(second, userId);
    expect((await allocate(second, regSecond)).paddleNumber).toBe(142);

    const third = await newSale();
    await allocate(third, await approvedRegistration(third, await newBidder()), 142);
    const regThird = await approvedRegistration(third, userId);
    expect((await allocate(third, regThird)).paddleNumber).toBe(100);
  });

  it("does not partly assign: a failure after the allocation undoes it", async () => {
    const saleId = await newSale();
    const a = await approvedRegistration(saleId, await newBidder());
    await expect(
      db.transaction(async (tx) => {
        await allocator.allocate(tx, { saleId, registrationId: a });
        throw new Error("later step failed");
      }),
    ).rejects.toThrow("later step failed");
    expect((await registrationOf(a))?.paddleNumber).toBeNull();
    expect(await ledgerOf(saleId)).toEqual([]);
  });

  /** What the previous release does: it changes the registration and never writes the ledger. */
  const oldCodeSets = (registrationId: string, paddleNumber: number | null) =>
    db
      .update(saleRegistration)
      .set({ paddleNumber })
      .where(eq(saleRegistration.id, registrationId));

  describe("when the previous release has written registrations without the ledger", () => {
    it("lets staff clear and assign again after the old desk changed the number, with no lockout", async () => {
      const saleId = await newSale();
      const a = await approvedRegistration(saleId, await newBidder());
      const b = await approvedRegistration(saleId, await newBidder());
      await allocate(saleId, a, 120);
      await oldCodeSets(a, 135);

      await clearPaddle(a);
      expect(await registrationOf(a)).toMatchObject({ paddleNumber: null });
      const afterClear = await ledgerOf(saleId);
      expect(afterClear.map((r) => [r.paddleNumber, r.releasedReason])).toEqual([
        [120, "changed"],
        [135, "cleared"],
      ]);

      const again = await paddles.changePaddle({
        saleId,
        registrationId: a,
        requestedPaddleNumber: null,
      });
      expect(again.outcome).toBe("assigned");
      // Neither number A held is free for anyone else.
      expect((await allocate(saleId, b)).paddleNumber).toBe(100);
      await expect(allocate(saleId, b, 135)).rejects.toBeInstanceOf(SalePaddleTakenError);
      await expect(allocate(saleId, b, 120)).rejects.toBeInstanceOf(SalePaddleTakenError);
    });

    it("records a number the old code gave, so it is never reused after it is cleared", async () => {
      const saleId = await newSale();
      const a = await approvedRegistration(saleId, await newBidder());
      const b = await approvedRegistration(saleId, await newBidder());
      await oldCodeSets(a, 140);

      await allocate(saleId, a);
      await clearPaddle(a);

      await expect(allocate(saleId, b, 140)).rejects.toBeInstanceOf(SalePaddleTakenError);
      expect((await allocate(saleId, b)).paddleNumber).toBe(100);
    });

    it("assigns a bidder the old code cleared, and keeps what the old code gave them on check-in", async () => {
      const saleId = await newSale();
      const first = await newBidder();
      const a = await approvedRegistration(saleId, first);
      await allocate(saleId, a, 120);
      await oldCodeSets(a, null);

      const reassigned = await allocate(saleId, a);
      expect(reassigned.paddleNumber).toBe(120);

      const second = await newBidder();
      const b = await approvedRegistration(saleId, second);
      await allocate(saleId, b, 150);
      await oldCodeSets(b, 160);
      const checkedIn = await checkIns.checkInWithPaddle({
        saleId,
        userId: second,
        buyerLegalEntityId: entityId,
        decidedByUserId: staff,
        assignPaddle: true,
        requestedPaddleNumber: null,
      });
      expect(checkedIn.paddleNumber).toBe(160);
      expect(
        (await ledgerOf(saleId)).filter((r) => r.registrationId === b && !r.releasedReason),
      ).toHaveLength(1);
    });
  });

  describe("the paddle range", () => {
    it("takes the lowest free number even when a very large one is held", async () => {
      const saleId = await newSale();
      const holder = await approvedRegistration(saleId, await newBidder());
      await allocate(saleId, holder, 99999);
      const next = await approvedRegistration(saleId, await newBidder());
      expect((await allocate(saleId, next)).paddleNumber).toBe(100);
    });

    it("refuses numbers outside 100 to 99999, and the database refuses them too", async () => {
      const saleId = await newSale();
      const a = await approvedRegistration(saleId, await newBidder());
      await expect(allocate(saleId, a, 100000)).rejects.toBeInstanceOf(RangeError);
      await expect(allocate(saleId, a, 2147483647)).rejects.toBeInstanceOf(RangeError);
      await expect(oldCodeSets(a, 100000)).rejects.toThrow();
      await expect(oldCodeSets(a, 2147483647)).rejects.toThrow();
    });

    it("says so when every number in the range has been used", async () => {
      const saleId = await newSale();
      await db.execute(
        sql`insert into sale_paddle (sale_id, paddle_number, released_at, released_reason)
            select ${saleId}::uuid, n, now(), 'cleared' from generate_series(100, 99999) n`,
      );
      const a = await approvedRegistration(saleId, await newBidder());
      await expect(allocate(saleId, a)).rejects.toBeInstanceOf(SalePaddleExhaustedError);
    }, 60_000);
  });

  describe("the two staff paths", () => {
    it("gives a number through the repository without marking the bidder present", async () => {
      const saleId = await newSale();
      const a = await approvedRegistration(saleId, await newBidder());

      const given = await paddles.changePaddle({
        saleId,
        registrationId: a,
        requestedPaddleNumber: null,
      });
      expect(given).toEqual({ paddleNumber: 100, outcome: "assigned", previousPaddleNumber: null });
      expect(await registrationOf(a)).toMatchObject({ paddleNumber: 100, checkedInAt: null });
    });

    it("changes the number of a checked-in bidder, keeps them checked in, and never gives the old number out again", async () => {
      const saleId = await newSale();
      const a = await approvedRegistration(saleId, await newBidder());
      const b = await approvedRegistration(saleId, await newBidder());
      await db.update(saleRegistration).set({ checkedInAt: now }).where(eq(saleRegistration.id, a));
      await allocate(saleId, a, 150);

      const next = await paddles.changePaddle({
        saleId,
        registrationId: a,
        requestedPaddleNumber: null,
      });
      expect(next).toEqual({ paddleNumber: 100, outcome: "changed", previousPaddleNumber: 150 });
      expect(await registrationOf(a)).toMatchObject({ paddleNumber: 100, checkedInAt: now });

      const typed = await paddles.changePaddle({
        saleId,
        registrationId: a,
        requestedPaddleNumber: 210,
      });
      expect(typed).toEqual({ paddleNumber: 210, outcome: "changed", previousPaddleNumber: 100 });

      // Neither number A gave up goes to anyone else, or back to A on a "next free" change.
      await expect(allocate(saleId, b, 150)).rejects.toBeInstanceOf(SalePaddleTakenError);
      await expect(allocate(saleId, b, 100)).rejects.toBeInstanceOf(SalePaddleTakenError);
      const again = await paddles.changePaddle({
        saleId,
        registrationId: a,
        requestedPaddleNumber: null,
      });
      expect(again.paddleNumber).toBe(101);
      expect(again.previousPaddleNumber).toBe(210);
      expect((await ledgerOf(saleId)).map((r) => [r.paddleNumber, r.releasedReason])).toEqual([
        [100, "changed"],
        [101, null],
        [150, "changed"],
        [210, "changed"],
      ]);
    });

    it("leaves the number and the check-in alone when the change's record fails", async () => {
      const saleId = await newSale();
      const a = await approvedRegistration(saleId, await newBidder());
      await db.update(saleRegistration).set({ checkedInAt: now }).where(eq(saleRegistration.id, a));
      await allocate(saleId, a, 150);

      await expect(
        paddles.changePaddle(
          { saleId, registrationId: a, requestedPaddleNumber: null },
          async () => {
            throw new Error("outbox unavailable");
          },
        ),
      ).rejects.toThrow("outbox unavailable");
      expect(await registrationOf(a)).toMatchObject({ paddleNumber: 150, checkedInAt: now });
      expect((await ledgerOf(saleId)).map((r) => [r.paddleNumber, r.releasedReason])).toEqual([
        [150, null],
      ]);
    });

    it("undoes a check-in and keeps the paddle, in the ledger and on the registration", async () => {
      const saleId = await newSale();
      const a = await approvedRegistration(saleId, await newBidder());
      await db.update(saleRegistration).set({ checkedInAt: now }).where(eq(saleRegistration.id, a));
      await allocate(saleId, a, 150);

      const written: unknown[] = [];
      const undone = await paddles.undoCheckIn(
        { saleId, registrationId: a },
        async (_tx, result) => {
          written.push(result);
        },
      );
      expect(undone).toMatchObject({ registrationId: a, saleId, paddleNumber: 150 });
      expect(written).toHaveLength(1);
      expect(await registrationOf(a)).toMatchObject({ paddleNumber: 150, checkedInAt: null });
      expect((await ledgerOf(saleId)).map((r) => [r.paddleNumber, r.releasedReason])).toEqual([
        [150, null],
      ]);
    });

    it("does nothing, and records nothing, when the bidder was not checked in", async () => {
      const saleId = await newSale();
      const a = await approvedRegistration(saleId, await newBidder());
      await allocate(saleId, a, 150);

      const written: unknown[] = [];
      const undone = await paddles.undoCheckIn(
        { saleId, registrationId: a },
        async (_tx, result) => {
          written.push(result);
        },
      );
      expect(undone).toBeNull();
      expect(written).toEqual([]);
    });

    it("undoes a check-in only inside its own sale", async () => {
      const saleId = await newSale();
      const otherSale = await newSale();
      const a = await approvedRegistration(saleId, await newBidder());
      await db.update(saleRegistration).set({ checkedInAt: now }).where(eq(saleRegistration.id, a));

      expect(await paddles.undoCheckIn({ saleId: otherSale, registrationId: a })).toBeNull();
      expect((await registrationOf(a))?.checkedInAt).not.toBeNull();
    });

    it("lists only the checked-in bidders on the roster, in paddle order", async () => {
      const saleId = await newSale();
      const arrived = await approvedRegistration(saleId, await newBidder());
      const early = await approvedRegistration(saleId, await newBidder());
      const notArrived = await approvedRegistration(saleId, await newBidder());
      await allocate(saleId, arrived, 160);
      await allocate(saleId, early, 130);
      await allocate(saleId, notArrived, 140);
      for (const id of [arrived, early]) {
        await db
          .update(saleRegistration)
          .set({ checkedInAt: now })
          .where(eq(saleRegistration.id, id));
      }

      const roster = await paddles.listRosterForSale(saleId);
      expect(roster.map((row) => row.paddleNumber)).toEqual([130, 160]);
      expect(await paddles.findBySaleAndPaddle(saleId, 140)).toMatchObject({
        checkedInAt: null,
      });
      expect(await paddles.findBySaleAndPaddle(saleId, 160)).toMatchObject({ checkedInAt: now });
    });

    it("writes no ledger rows when nothing has drifted", async () => {
      const saleId = await newSale();
      const a = await approvedRegistration(saleId, await newBidder());
      const b = await approvedRegistration(saleId, await newBidder());
      await allocate(saleId, a, 150);
      const before = await ledgerVersions(saleId);

      await allocate(saleId, b);
      const after = await ledgerVersions(saleId);
      expect(after).toEqual(expect.arrayContaining(before));
      expect(after).toHaveLength(before.length + 1);
    });

    it("refuses a number held by someone else with the taken error, changing nothing", async () => {
      const saleId = await newSale();
      const holder = await approvedRegistration(saleId, await newBidder());
      await allocate(saleId, holder, 300);
      const b = await approvedRegistration(saleId, await newBidder());

      await expect(
        paddles.changePaddle({
          saleId,
          registrationId: b,
          requestedPaddleNumber: 300,
        }),
      ).rejects.toBeInstanceOf(SalePaddleTakenError);
      expect(await registrationOf(b)).toMatchObject({ paddleNumber: null, checkedInAt: null });
    });

    it("checks a walk-in in with the bidder's last number, recorded as a desk registration", async () => {
      const saleId = await newSale();
      const userId = await newBidder(177);

      const result = await checkIns.checkInWithPaddle({
        saleId,
        userId,
        buyerLegalEntityId: entityId,
        decidedByUserId: staff,
        assignPaddle: true,
        requestedPaddleNumber: null,
      });

      expect(result.paddleNumber).toBe(177);
      const registration = await registrationOf(result.registrationId);
      expect(registration).toMatchObject({ paddleNumber: 177, origin: "desk" });
      expect(registration?.checkedInAt).not.toBeNull();
      expect((await ledgerOf(saleId)).map((r) => [r.paddleNumber, r.registrationId])).toEqual([
        [177, result.registrationId],
      ]);
    });

    it("checks in without a paddle when asked, and keeps the paddle of one who has it", async () => {
      const saleId = await newSale();
      const present = await newBidder();
      const withoutPaddle = await checkIns.checkInWithPaddle({
        saleId,
        userId: present,
        buyerLegalEntityId: entityId,
        decidedByUserId: staff,
        assignPaddle: false,
        requestedPaddleNumber: null,
      });
      expect(withoutPaddle.paddleNumber).toBeNull();
      expect(await ledgerOf(saleId)).toEqual([]);

      const holder = await newBidder();
      const holderReg = await approvedRegistration(saleId, holder);
      await allocate(saleId, holderReg, 222);
      const again = await checkIns.checkInWithPaddle({
        saleId,
        userId: holder,
        buyerLegalEntityId: entityId,
        decidedByUserId: staff,
        assignPaddle: true,
        requestedPaddleNumber: null,
      });
      expect(again.paddleNumber).toBe(222);
      expect(await registrationOf(holderReg)).toMatchObject({ paddleNumber: 222 });
    });

    it("refuses a desk check-in on a number someone else has held, as it always did", async () => {
      const saleId = await newSale();
      const taken = await approvedRegistration(saleId, await newBidder());
      await allocate(saleId, taken, 140);

      await expect(
        checkIns.checkInWithPaddle({
          saleId,
          userId: await newBidder(),
          buyerLegalEntityId: entityId,
          decidedByUserId: staff,
          assignPaddle: true,
          requestedPaddleNumber: 140,
        }),
      ).rejects.toMatchObject({ code: "paddle_taken" });
    });

    it("lets check-ins and assignments run together without a deadlock or a repeated number", async () => {
      const saleId = await newSale();
      const registrations = await Promise.all(
        Array.from({ length: 8 }, async () => approvedRegistration(saleId, await newBidder())),
      );
      const walkIns = await Promise.all(Array.from({ length: 8 }, () => newBidder()));

      const outcomes = await Promise.all([
        ...registrations.map((registrationId) =>
          paddles.changePaddle({
            saleId,
            registrationId,
            requestedPaddleNumber: null,
          }),
        ),
        ...walkIns.map((userId) =>
          checkIns.checkInWithPaddle({
            saleId,
            userId,
            buyerLegalEntityId: entityId,
            decidedByUserId: staff,
            assignPaddle: true,
            requestedPaddleNumber: null,
          }),
        ),
      ]);

      const numbers = outcomes.map((o) => o.paddleNumber).sort((a, b) => (a ?? 0) - (b ?? 0));
      expect(numbers).toEqual(Array.from({ length: 16 }, (_, i) => 100 + i));
    }, 60_000);
  });

  describe("approving a registration", () => {
    const registrations = new DrizzleSaleRegistrationRepository(db, allocator);

    async function pendingRegistration(saleId: string, userId: string): Promise<string> {
      const [row] = await db
        .insert(saleRegistration)
        .values({ saleId, userId, buyerLegalEntityId: entityId, status: "pending" })
        .returning({ id: saleRegistration.id });
      return row?.id as string;
    }

    it("approves and gives a paddle together, without marking the bidder as arrived", async () => {
      const saleId = await newSale();
      const a = await pendingRegistration(saleId, await newBidder(147));
      const seen: unknown[] = [];

      const approved = await registrations.approveWithPaddle(a, staff, async (_tx, result) => {
        seen.push(result.paddle);
      });

      expect(approved?.paddle).toEqual({ paddleNumber: 147, outcome: "assigned" });
      expect(approved?.registration).toMatchObject({ status: "approved", paddleNumber: 147 });
      expect(seen).toEqual([{ paddleNumber: 147, outcome: "assigned" }]);
      expect(await registrationOf(a)).toMatchObject({
        status: "approved",
        paddleNumber: 147,
        checkedInAt: null,
        decidedByUserId: staff,
      });
      expect((await ledgerOf(saleId)).map((r) => r.paddleNumber)).toEqual([147]);
    });

    it("saves neither the approval nor the paddle when the hook fails", async () => {
      const saleId = await newSale();
      const a = await pendingRegistration(saleId, await newBidder());

      await expect(
        registrations.approveWithPaddle(a, staff, async () => {
          throw new Error("could not record");
        }),
      ).rejects.toThrow("could not record");

      expect(await registrationOf(a)).toMatchObject({ status: "pending", paddleNumber: null });
      expect(await ledgerOf(saleId)).toEqual([]);
    });

    it("takes no paddle and calls nothing when the registration is no longer pending", async () => {
      const saleId = await newSale();
      const a = await pendingRegistration(saleId, await newBidder());
      await registrations.approveWithPaddle(a, staff);
      let called = false;

      const second = await registrations.approveWithPaddle(a, staff, async () => {
        called = true;
      });

      expect(second).toBeNull();
      expect(called).toBe(false);
      expect(await ledgerOf(saleId)).toHaveLength(1);
    });

    it("gives concurrent approvals in one sale distinct numbers", async () => {
      const saleId = await newSale();
      const ids = await Promise.all(
        Array.from({ length: 8 }, async () => pendingRegistration(saleId, await newBidder())),
      );
      const results = await Promise.all(
        ids.map((id) => registrations.approveWithPaddle(id, staff)),
      );
      const numbers = results
        .map((r) => r?.paddle.paddleNumber)
        .sort((x, y) => (x ?? 0) - (y ?? 0));
      expect(numbers).toEqual(Array.from({ length: 8 }, (_, i) => 100 + i));
    }, 60_000);

    it("keeps the number a re-requesting bidder held before", async () => {
      const saleId = await newSale();
      const a = await pendingRegistration(saleId, await newBidder());
      await db
        .update(saleRegistration)
        .set({ paddleNumber: 120 })
        .where(eq(saleRegistration.id, a));

      const approved = await registrations.approveWithPaddle(a, staff);
      expect(approved?.paddle).toEqual({ paddleNumber: 120, outcome: "kept" });
    });
  });
});
