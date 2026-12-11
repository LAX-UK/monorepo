import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { legalEntity, lot, pageCover, user } from "@auction/db/schema";
import type { PageCoverPick } from "@auction/types";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { DrizzlePageCoverRepository } from "./drizzle-page-cover.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

const pick = (overrides: Partial<PageCoverPick> = {}): PageCoverPick => ({
  pageKey: "sell",
  imageKey: "uploads/sell.jpg",
  width: 3000,
  height: 1500,
  focal: { x: 0.4, y: 0.5 },
  phoneCrop: { x: 0.1, y: 0.1, width: 0.6, height: 0.7 },
  look: "photo",
  creditLotId: null,
  alt: null,
  ...overrides,
});

describe.skipIf(!HAS_DB)("DrizzlePageCoverRepository (integration)", () => {
  it("stores, replaces and removes a page's picture, and keeps the table's rules", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
    const db = createDb(process.env.DATABASE_URL!);
    const rollback = new Error("rollback_test_tx");
    const now = new Date();
    const tag = randomUUID().slice(0, 8);
    const userId = `page-cover-user-${tag}`;
    const sellerId = randomUUID();
    const [lotA, lotGone] = [randomUUID(), randomUUID()];

    try {
      await db.transaction(async (tx) => {
        await tx.insert(user).values({
          id: userId,
          name: "Page Cover",
          email: `${userId}@integration.test`,
          emailVerified: true,
          createdAt: now,
          updatedAt: now,
        });
        await tx.insert(legalEntity).values({
          id: sellerId,
          displayName: "Seller",
          kind: "organisation",
          subkind: "gallery",
          createdByUserId: userId,
          status: "approved",
          createdAt: now,
          updatedAt: now,
        });
        const newLot = (id: string, deleted: boolean) => ({
          id,
          title: "Lot",
          auctionType: "english" as const,
          startingPrice: "100.00",
          currentPrice: "100.00",
          minBidIncrement: "10.00",
          sellerLegalEntityId: sellerId,
          images: ["uploads/lot-1.jpg"],
          startTime: new Date(now.getTime() - 3_600_000),
          endTime: new Date(now.getTime() + 3_600_000),
          deletedAt: deleted ? now : null,
          createdAt: now,
          updatedAt: now,
        });
        await tx.insert(lot).values([newLot(lotA, false), newLot(lotGone, true)]);

        const covers = new DrizzlePageCoverRepository(tx as never, () => now);

        // A picture is stored whole, with who changed it and when.
        const stored = await covers.upsert(pick({ creditLotId: lotA }), userId);
        expect(stored).toMatchObject({ ...pick({ creditLotId: lotA }), updatedBy: userId });
        expect(stored.updatedAt).toEqual(now);
        const listed = (await covers.findAll()).filter((row) => row.pageKey === "sell");
        expect(listed).toHaveLength(1);
        expect(listed[0]).toMatchObject(pick({ creditLotId: lotA }));

        // A second write replaces the page's picture, and a missing phone crop reads back as null.
        await covers.upsert(pick({ imageKey: "uploads/other.jpg", phoneCrop: null }), userId);
        const replaced = (await covers.findAll()).filter((row) => row.pageKey === "sell");
        expect(replaced).toHaveLength(1);
        expect(replaced[0]).toMatchObject({
          imageKey: "uploads/other.jpg",
          phoneCrop: null,
          creditLotId: null,
        });

        // The write and the work done in its transaction succeed or fail together.
        let ran = 0;
        await covers.upsert(pick({ pageKey: "about" }), userId, async () => {
          ran += 1;
        });
        expect(ran).toBe(1);
        await expect(
          tx.transaction(async (inner) => {
            const inside = new DrizzlePageCoverRepository(inner as never);
            await inside.upsert(pick({ pageKey: "private_sales" }), userId, async () => {
              throw new Error("audit failed");
            });
          }),
        ).rejects.toThrow("audit failed");
        expect(
          (await covers.findAll()).filter((row) => row.pageKey === "private_sales"),
        ).toHaveLength(0);

        // Credit lots: a live lot is described for staff (not yet sold, here); a deleted or
        // unknown one is not found.
        expect(await covers.findCreditLot(lotA)).toEqual({
          id: lotA,
          title: "Lot",
          lotNumber: null,
          saleName: null,
          status: "draft",
          hasWinner: false,
        });
        expect(await covers.findCreditLot(lotGone)).toBeNull();
        expect(await covers.findCreditLot(randomUUID())).toBeNull();

        // A lot deleted for good leaves the picture and clears its credit.
        await covers.upsert(pick({ pageKey: "about", creditLotId: lotA }), userId);
        await tx.delete(lot).where(eq(lot.id, lotA));
        const [after] = (await covers.findAll()).filter((row) => row.pageKey === "about");
        expect(after?.creditLotId).toBeNull();

        // The table refuses a description over 300 characters, a half-set phone crop and a focal
        // point outside the picture.
        await expect(
          tx.transaction(async (inner) => {
            await inner
              .update(pageCover)
              .set({ alt: "a".repeat(301) })
              .where(eq(pageCover.pageKey, "about"));
          }),
        ).rejects.toThrow();
        await expect(
          tx.transaction(async (inner) => {
            await inner
              .update(pageCover)
              .set({ phoneCropX: 0.2, phoneCropY: null })
              .where(eq(pageCover.pageKey, "about"));
          }),
        ).rejects.toThrow();
        await expect(
          tx.transaction(async (inner) => {
            await inner
              .update(pageCover)
              .set({ focalX: 1.5 })
              .where(eq(pageCover.pageKey, "about"));
          }),
        ).rejects.toThrow();

        // Removing runs the audit work only when there was a picture to remove.
        let removedAudits = 0;
        const audit = async () => {
          removedAudits += 1;
        };
        expect(await covers.remove("about", audit)).toBe(true);
        expect(await covers.remove("about", audit)).toBe(false);
        expect(removedAudits).toBe(1);

        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
  });
});
