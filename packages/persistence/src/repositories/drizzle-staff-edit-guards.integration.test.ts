import { randomUUID } from "node:crypto";
import { type Database, createDb } from "@auction/db";
import {
  bidIdentityDirectory,
  legalEntity,
  lot,
  sale,
  saleRegistration,
  user,
} from "@auction/db/schema";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LOT_STATUS_CHANGED_CODE, LotError } from "../lib/lot.error.js";
import { DrizzleLotSoftDeleteSideEffects } from "./drizzle-lot-soft-delete.side-effects.js";
import { DrizzleLotRepository } from "./drizzle-lot.repository.js";
import { DrizzleSaleRegistrationRepository } from "./drizzle-sale-registration.repository.js";
import { DrizzleSaleSoftDeleteSideEffects } from "./drizzle-sale-soft-delete.side-effects.js";
import { DrizzleSaleRepository } from "./drizzle-sale.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("staff edit guards (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const lots = new DrizzleLotRepository(db);
  const registrations = new DrizzleSaleRegistrationRepository(db);
  const sales = new DrizzleSaleRepository(db);
  const tag = randomUUID();
  const staffId = `edit-staff-${tag}`;
  const bidderId = `edit-bidder-${tag}`;
  const sellerId = randomUUID();
  const buyerId = randomUUID();
  const saleId = randomUUID();
  const lotId = randomUUID();
  const now = new Date();
  const hour = 3_600_000;

  beforeAll(async () => {
    for (const id of [staffId, bidderId]) {
      await db.insert(user).values({
        id,
        name: id,
        email: `${id}@integration.test`,
        emailVerified: true,
        createdAt: now,
        updatedAt: now,
      });
    }
    // Approving gives the bidder a paddle, which remembers it on their profile: they need an identity.
    await db.insert(bidIdentityDirectory).values({
      subjectId: bidderId,
      email: `${bidderId}@integration.test`,
      name: bidderId,
      emailVerified: true,
      identityCreatedAt: now,
    });
    for (const [id, kind, subkind] of [
      [sellerId, "individual", "private_collector"],
      [buyerId, "individual", "private_collector"],
    ] as const) {
      await db.insert(legalEntity).values({
        id,
        displayName: `Edit guard ${id.slice(0, 4)}`,
        kind,
        subkind,
        createdByUserId: staffId,
        status: "approved",
        createdAt: now,
        updatedAt: now,
      });
    }
    await db.insert(sale).values({
      id: saleId,
      title: `Edit guards ${tag.slice(0, 4)}`,
      status: "draft",
      startTime: new Date(now.getTime() + 24 * hour),
      endTime: new Date(now.getTime() + 48 * hour),
      createdByLegalEntityId: sellerId,
    });
    await db.insert(lot).values({
      id: lotId,
      title: "Edit guard lot",
      images: [],
      auctionType: "english",
      startingPrice: "100.00",
      currentPrice: "100.00",
      minBidIncrement: "10.00",
      startTime: new Date(now.getTime() + 24 * hour),
      endTime: new Date(now.getTime() + 48 * hour),
      status: "scheduled",
      sellerLegalEntityId: sellerId,
      createdAt: now,
      updatedAt: now,
    });
  });

  afterAll(async () => {
    await db.delete(saleRegistration).where(eq(saleRegistration.saleId, saleId));
    await db.delete(lot).where(eq(lot.id, lotId));
    await db.delete(sale).where(eq(sale.id, saleId));
    await db.delete(legalEntity).where(inArray(legalEntity.id, [sellerId, buyerId]));
    await db.delete(user).where(inArray(user.id, [staffId, bidderId]));
  });

  describe("lot update guarded by status", () => {
    it("writes while the lot still has the status the edit was checked against", async () => {
      const updated = await lots.update(lotId, { title: "Renamed" }, { onlyIfStatus: "scheduled" });
      expect(updated.title).toBe("Renamed");
    });

    it("refuses and changes nothing once the lot has opened", async () => {
      await db
        .update(lot)
        .set({ status: "active", currentPrice: "1100.00" })
        .where(eq(lot.id, lotId));

      const attempt = lots.update(
        lotId,
        { title: "Late edit", startingPrice: "50.00" },
        { onlyIfStatus: "scheduled" },
      );

      await expect(attempt).rejects.toMatchObject({
        status: 409,
        code: LOT_STATUS_CHANGED_CODE,
      });
      await expect(attempt).rejects.toBeInstanceOf(LotError);
      const [row] = await db.select().from(lot).where(eq(lot.id, lotId));
      expect(row?.title).toBe("Renamed");
      expect(row?.currentPrice).toBe("1100.00");
      expect(row?.startingPrice).toBe("100.00");
    });
  });

  describe("registration decisions are compare-and-set", () => {
    it("lets exactly one of two simultaneous decisions through", async () => {
      const [reg] = await db
        .insert(saleRegistration)
        .values({ saleId, userId: bidderId, buyerLegalEntityId: buyerId })
        .returning({ id: saleRegistration.id });
      const id = reg?.id as string;

      const [approved, rejected] = await Promise.all([
        registrations.approveWithPaddle(id, staffId),
        registrations.setRejected(id, staffId, "Not eligible"),
      ]);

      expect([approved, rejected].filter((r) => r !== null)).toHaveLength(1);
      const [row] = await db.select().from(saleRegistration).where(eq(saleRegistration.id, id));
      expect(row?.status).toBe(approved ? "approved" : "rejected");
    });

    it("does not decide a withdrawn registration or change the limit of one that is not approved", async () => {
      const [reg] = await db
        .update(saleRegistration)
        .set({ status: "withdrawn" })
        .where(eq(saleRegistration.saleId, saleId))
        .returning({ id: saleRegistration.id });
      const id = reg?.id as string;

      expect(await registrations.approveWithPaddle(id, staffId)).toBeNull();
      expect(await registrations.setRejected(id, staffId, null)).toBeNull();
      expect(await registrations.updateBidLimit(id, "500.00", staffId)).toBeNull();
      const [row] = await db.select().from(saleRegistration).where(eq(saleRegistration.id, id));
      expect(row?.status).toBe("withdrawn");
      expect(row?.bidLimit).toBeNull();
    });
  });

  describe("sale row lock", () => {
    it("makes a second locker wait until the first transaction ends", async () => {
      const order: string[] = [];
      let releaseFirst: () => void = () => undefined;
      const firstHolds = new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });
      let firstLocked: () => void = () => undefined;
      const firstHasLock = new Promise<void>((resolve) => {
        firstLocked = resolve;
      });

      const first = db.transaction(async (tx) => {
        await new DrizzleSaleRepository(tx as unknown as Database).findByIdForUpdate(saleId);
        firstLocked();
        await firstHolds;
        order.push("first done");
      });
      await firstHasLock;
      const second = db.transaction(async (tx) => {
        const locked = await new DrizzleSaleRepository(tx as unknown as Database).findByIdForUpdate(
          saleId,
        );
        order.push("second locked");
        return locked?.id;
      });

      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(order).toEqual([]);
      releaseFirst();
      await first;
      expect(await second).toBe(saleId);
      expect(order).toEqual(["first done", "second locked"]);
      expect(await sales.findById(saleId)).not.toBeNull();
    });
  });
  describe("registration changes that must not repeat or misreport", () => {
    const freshRegistration = async (status: "pending" | "approved" | "rejected" | "withdrawn") => {
      await db.delete(saleRegistration).where(eq(saleRegistration.saleId, saleId));
      const [reg] = await db
        .insert(saleRegistration)
        .values({ saleId, userId: bidderId, buyerLegalEntityId: buyerId, status })
        .returning({ id: saleRegistration.id });
      return reg?.id as string;
    };

    it("leaves an approved registration alone when a re-register request repeats", async () => {
      const id = await freshRegistration("approved");

      const row = await registrations.reactivateToPending(id, "250.00");

      expect(row?.status).toBe("approved");
      const [stored] = await db.select().from(saleRegistration).where(eq(saleRegistration.id, id));
      expect(stored?.status).toBe("approved");
      expect(stored?.bidLimit).toBeNull();
    });

    it("reopens a rejected registration once", async () => {
      const id = await freshRegistration("rejected");

      const [first, second] = await Promise.all([
        registrations.reactivateToPending(id, "250.00"),
        registrations.reactivateToPending(id, "250.00"),
      ]);

      expect(first?.status).toBe("pending");
      expect(second?.status).toBe("pending");
      const [stored] = await db.select().from(saleRegistration).where(eq(saleRegistration.id, id));
      expect(stored?.status).toBe("pending");
      expect(stored?.bidLimit).toBe("250.00");
    });

    it("reports the limit each bid-limit change replaced, even when two run at once", async () => {
      const id = await freshRegistration("approved");
      await registrations.updateBidLimit(id, "100.00", staffId);

      const [a, b] = await Promise.all([
        registrations.updateBidLimit(id, "200.00", staffId),
        registrations.updateBidLimit(id, "300.00", staffId),
      ]);

      const replaced = [a?.previousBidLimit, b?.previousBidLimit].sort();
      const [stored] = await db.select().from(saleRegistration).where(eq(saleRegistration.id, id));
      // One change replaced 100.00; the other replaced the first change's value.
      expect(replaced).toContain("100.00");
      expect(replaced.filter((v) => v !== "100.00")).toEqual([
        stored?.bidLimit === "200.00" ? "300.00" : "200.00",
      ]);
    });
  });

  describe("lot edit: lock, re-check, update", () => {
    it("makes the opening wait for an edit that holds the lot, and the edit lands against the status it checked", async () => {
      await db
        .update(lot)
        .set({ status: "scheduled", currentPrice: "100.00", title: "Before" })
        .where(eq(lot.id, lotId));
      let releaseEditor: () => void = () => undefined;
      const editorHolds = new Promise<void>((resolve) => {
        releaseEditor = resolve;
      });
      let editorLocked: () => void = () => undefined;
      const editorHasLock = new Promise<void>((resolve) => {
        editorLocked = resolve;
      });
      const asRepo = (tx: unknown) => new DrizzleLotRepository(tx as Database);

      const editor = db.transaction(async (tx) => {
        const locked = await asRepo(tx).findByIdForUpdate(lotId);
        editorLocked();
        await editorHolds;
        expect(locked?.status).toBe("scheduled");
        return asRepo(tx).update(lotId, { title: "Edited" }, { onlyIfStatus: "scheduled" });
      });
      await editorHasLock;
      let opened = false;
      const opening = db.transaction(async (tx) => {
        await asRepo(tx).findByIdForUpdate(lotId);
        await asRepo(tx).updateStatus(lotId, "active");
        opened = true;
      });

      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(opened).toBe(false);
      releaseEditor();
      expect((await editor).title).toBe("Edited");
      await opening;
      const [row] = await db.select().from(lot).where(eq(lot.id, lotId));
      expect(row?.status).toBe("active");
      expect(row?.title).toBe("Edited");
    });
  });
  describe("sale before lot for delete and publish", () => {
    const deleteSaleId = randomUUID();
    const deleteLotId = randomUUID();

    beforeAll(async () => {
      await db.insert(sale).values({
        id: deleteSaleId,
        title: `Delete order ${tag.slice(0, 4)}`,
        status: "draft",
        startTime: new Date(now.getTime() + 24 * hour),
        endTime: new Date(now.getTime() + 48 * hour),
        createdByLegalEntityId: sellerId,
      });
      await db.insert(lot).values({
        id: deleteLotId,
        saleId: deleteSaleId,
        title: "Delete order lot",
        images: [],
        auctionType: "english",
        startingPrice: "100.00",
        currentPrice: "100.00",
        minBidIncrement: "10.00",
        startTime: new Date(now.getTime() + 24 * hour),
        endTime: new Date(now.getTime() + 48 * hour),
        status: "draft",
        sellerLegalEntityId: sellerId,
        createdAt: now,
        updatedAt: now,
      });
    });

    afterAll(async () => {
      await db.delete(lot).where(eq(lot.id, deleteLotId));
      await db.delete(sale).where(eq(sale.id, deleteSaleId));
    });

    const holdSaleLock = async () => {
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      let locked: () => void = () => undefined;
      const hasLock = new Promise<void>((resolve) => {
        locked = resolve;
      });
      const holder = db.transaction(async (tx) => {
        await new DrizzleSaleRepository(tx as unknown as Database).findByIdForUpdate(deleteSaleId);
        locked();
        await held;
      });
      await hasLock;
      return { release, holder };
    };

    const settlesWithin = async (promise: Promise<unknown>, ms: number) =>
      Promise.race([
        promise.then(
          () => true,
          () => true,
        ),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms)),
      ]);

    it("makes a lot delete wait for whoever holds the lot's sale", async () => {
      const { release, holder } = await holdSaleLock();
      const deleting = new DrizzleLotSoftDeleteSideEffects(db).softDeleteLot({
        lotId: deleteLotId,
        actorUserId: staffId,
        deletedAt: new Date(),
        expectedStatus: "scheduled",
      });

      expect(await settlesWithin(deleting, 300)).toBe(false);
      release();
      await holder;
      // The lot was draft, not the scheduled status the delete was validated against.
      await expect(deleting).rejects.toMatchObject({ status: 409, code: LOT_STATUS_CHANGED_CODE });
      const [row] = await db.select().from(lot).where(eq(lot.id, deleteLotId));
      expect(row?.deletedAt).toBeNull();
    });

    it("makes a sale delete wait for whoever holds the sale", async () => {
      const { release, holder } = await holdSaleLock();
      const deleting = new DrizzleSaleSoftDeleteSideEffects(db).softDeleteCascade({
        saleId: deleteSaleId,
        actorUserId: staffId,
        deletedAt: new Date(),
        lotIds: [deleteLotId],
      });

      expect(await settlesWithin(deleting, 300)).toBe(false);
      release();
      await holder;
      await deleting;
      const [row] = await db.select().from(sale).where(eq(sale.id, deleteSaleId));
      expect(row?.deletedAt).not.toBeNull();
    });

    it("lets two resets over the same lots in opposite order both finish", async () => {
      const ids = [randomUUID(), randomUUID(), randomUUID()];
      await db.insert(lot).values(
        ids.map((id) => ({
          id,
          saleId,
          title: "Premium reset lot",
          images: [],
          auctionType: "english" as const,
          startingPrice: "100.00",
          currentPrice: "100.00",
          minBidIncrement: "10.00",
          buyerPremiumRate: "0.15",
          startTime: new Date(now.getTime() + 24 * hour),
          endTime: new Date(now.getTime() + 48 * hour),
          status: "draft" as const,
          sellerLegalEntityId: sellerId,
          createdAt: now,
          updatedAt: now,
        })),
      );
      try {
        const [forward, backward] = await Promise.all([
          lots.clearOwnPremiumOfUnopenedLots(saleId, ids),
          lots.clearOwnPremiumOfUnopenedLots(saleId, [...ids].reverse()),
        ]);

        // Each lot is reset once, by whichever reset reached it first.
        const resetBy = [...forward, ...backward].map((r) => r.lotId).sort();
        expect(resetBy).toEqual([...ids].sort());
      } finally {
        await db.delete(lot).where(inArray(lot.id, ids));
      }
    });

    it("schedules a lot for publish only while it is a draft lot of that sale", async () => {
      const otherLotId = randomUUID();
      await db.insert(lot).values({
        id: otherLotId,
        title: "Publish guard lot",
        images: [],
        auctionType: "english",
        startingPrice: "100.00",
        currentPrice: "100.00",
        minBidIncrement: "10.00",
        startTime: new Date(now.getTime() + 24 * hour),
        endTime: new Date(now.getTime() + 48 * hour),
        status: "draft",
        sellerLegalEntityId: sellerId,
        createdAt: now,
        updatedAt: now,
      });
      try {
        // Not in this sale (it belongs to no sale yet): nothing is written.
        expect(await lots.schedulePublishedLot(otherLotId, saleId)).toBe(false);
        await db.update(lot).set({ saleId }).where(eq(lot.id, otherLotId));
        expect(await lots.schedulePublishedLot(otherLotId, saleId)).toBe(true);
        // Already scheduled: a second publish does not touch it.
        expect(await lots.schedulePublishedLot(otherLotId, saleId)).toBe(false);
      } finally {
        await db.delete(lot).where(eq(lot.id, otherLotId));
      }
    });
  });
});
