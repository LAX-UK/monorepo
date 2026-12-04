import { randomUUID } from "node:crypto";
import { type Database, createDb } from "@auction/db";
import { legalEntity, lot, sale, saleRegistration, user } from "@auction/db/schema";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LOT_STATUS_CHANGED_CODE, LotError } from "../lib/lot.error.js";
import { DrizzleLotRepository } from "./drizzle-lot.repository.js";
import { DrizzleSaleRegistrationRepository } from "./drizzle-sale-registration.repository.js";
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
        registrations.setApproved(id, staffId),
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

      expect(await registrations.setApproved(id, staffId)).toBeNull();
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
});
