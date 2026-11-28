import { type Database, createDb } from "@auction/db";
import { atgAuctionLink, atgLotLink, legalEntity, lot, sale, user } from "@auction/db/schema";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { DrizzleAtgLinkReader } from "./drizzle-atg-link.reader.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("DrizzleAtgLinkReader (integration)", () => {
  const saleId = "a7b00000-0000-4000-8000-000000000001";
  const sellerUserId = "atg-reader-seller";
  const sellerLeId = "a7b00000-0000-4000-8000-000000000002";
  const linkedLotId = "a7b00000-0000-4000-8000-000000000011";
  const unlinkedLotId = "a7b00000-0000-4000-8000-000000000012";
  const cancelledLotId = "a7b00000-0000-4000-8000-000000000013";

  it("returns sale link state with every live lot, linked or not", async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL required");
    const db = createDb(databaseUrl);
    const rollback = new Error("rollback_atg_reader_test");
    const t = new Date("2026-10-01T00:00:00Z");

    try {
      await db.transaction(async (tx) => {
        await tx.insert(user).values({
          id: sellerUserId,
          name: "Seller",
          email: "atg-reader-seller@integration.test",
          emailVerified: true,
          createdAt: t,
          updatedAt: t,
        });
        await tx.insert(legalEntity).values({
          id: sellerLeId,
          displayName: "Gallery",
          kind: "organisation",
          subkind: "gallery",
          createdByUserId: sellerUserId,
          status: "approved",
          createdAt: t,
          updatedAt: t,
        });
        await tx.insert(sale).values({
          id: saleId,
          title: "ATG sale",
          startTime: new Date("2026-10-20T10:00:00Z"),
          endTime: new Date("2026-11-01T18:00:00Z"),
          createdByLegalEntityId: sellerLeId,
        });
        const base = {
          saleId,
          sellerLegalEntityId: sellerLeId,
          auctionType: "english" as const,
          startingPrice: "100",
          currentPrice: "100",
          startTime: new Date("2026-10-20T10:00:00Z"),
          endTime: new Date("2026-11-01T18:00:00Z"),
        };
        await tx.insert(lot).values([
          { ...base, id: linkedLotId, lotNumber: 1, title: "Linked" },
          { ...base, id: unlinkedLotId, lotNumber: 2, title: "Unlinked" },
          {
            ...base,
            id: cancelledLotId,
            lotNumber: 3,
            title: "Cancelled",
            status: "cancelled" as const,
          },
        ]);

        const reader = new DrizzleAtgLinkReader(tx as unknown as Database);
        expect(await reader.getSaleView(saleId)).toMatchObject({
          saleCancelled: false,
          linked: false,
          results: [],
        });

        await tx.insert(atgAuctionLink).values({
          saleId,
          atgAuctionId: "atg-a",
          remoteStatus: "published",
          atgApprovedAt: t,
          publishedAt: t,
          resultsSnapshot: [{ lotNumber: "1", hammerPrice: 1500 }],
        });
        await tx.insert(atgLotLink).values({
          lotId: linkedLotId,
          saleId,
          atgLotId: "atg-l1",
          imageNames: ["1", "1-1"],
          sold: true,
          hammerPrice: "1500.00",
        });

        const view = await reader.getSaleView(saleId);
        expect(view).toMatchObject({
          linked: true,
          atgAuctionId: "atg-a",
          remoteStatus: "published",
          approvedAt: t.toISOString(),
          publishedAt: t.toISOString(),
          results: [{ lotNumber: "1", hammerPrice: 1500 }],
        });
        expect(view?.lots).toEqual([
          expect.objectContaining({
            lotId: linkedLotId,
            atgLotId: "atg-l1",
            imageCount: 2,
            sold: true,
            hammerPrice: "1500.00",
          }),
          expect.objectContaining({ lotId: unlinkedLotId, atgLotId: null, imageCount: 0 }),
        ]);
        expect((await reader.getSaleSellingSummaries([saleId])).get(saleId)).toEqual({
          sellingPlatform: "atg",
          linked: true,
          remoteStatus: "published",
          approvedAt: t.toISOString(),
          soldLotCount: 1,
        });
        const lotSummaries = await reader.getLotSellingSummaries([linkedLotId, unlinkedLotId]);
        expect(lotSummaries.get(linkedLotId)).toMatchObject({
          saleId,
          sale: { sellingPlatform: "atg", linked: true },
          lot: { sold: true, lastError: null },
        });
        expect(lotSummaries.get(unlinkedLotId)).toMatchObject({ saleId, lot: null });
        await tx.update(sale).set({ status: "cancelled" }).where(eq(sale.id, saleId));
        expect((await reader.getSaleSellingSummaries([saleId])).get(saleId)?.sellingPlatform).toBe(
          "cancelled",
        );
        expect((await reader.getSaleView(saleId))?.saleCancelled).toBe(true);
        expect(await reader.findAtgLotId(linkedLotId)).toBe("atg-l1");
        expect(await reader.findAtgLotId(unlinkedLotId)).toBeNull();
        expect(await reader.getSaleView("a7b00000-0000-4000-8000-0000000000ff")).toBeNull();
        throw rollback;
      });
    } catch (err) {
      if (err !== rollback) throw err;
    }
  });

  it("counts sold, ended and total lots per sale, and reads each lot's result in one call", async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL required");
    const db = createDb(databaseUrl);
    const rollback = new Error("rollback_atg_reader_results_test");
    const t = new Date("2026-10-01T00:00:00Z");
    const userId = "atg-reader-results-seller";
    const leId = "a7b00000-0000-4000-8000-000000000102";
    const saleA = "a7b00000-0000-4000-8000-000000000101";
    const saleB = "a7b00000-0000-4000-8000-000000000103";
    const lotIds = [1, 2, 3, 4, 5, 6, 7].map(
      (n) => `a7b00000-0000-4000-8000-0000000002${String(n).padStart(2, "0")}`,
    ) as [string, string, string, string, string, string, string];

    try {
      await db.transaction(async (tx) => {
        await tx.insert(user).values({
          id: userId,
          name: "Seller",
          email: "atg-reader-results@integration.test",
          emailVerified: true,
          createdAt: t,
          updatedAt: t,
        });
        await tx.insert(legalEntity).values({
          id: leId,
          displayName: "Gallery",
          kind: "organisation",
          subkind: "gallery",
          createdByUserId: userId,
          status: "approved",
          createdAt: t,
          updatedAt: t,
        });
        const times = {
          startTime: new Date("2026-10-20T10:00:00Z"),
          endTime: new Date("2026-11-01T18:00:00Z"),
        };
        await tx.insert(sale).values([
          { id: saleA, title: "ATG sale A", createdByLegalEntityId: leId, ...times },
          { id: saleB, title: "ATG sale B", createdByLegalEntityId: leId, ...times },
        ]);
        const base = {
          sellerLegalEntityId: leId,
          auctionType: "english" as const,
          startingPrice: "100",
          currentPrice: "100",
          ...times,
        };
        await tx.insert(lot).values(
          lotIds.map((id, i) => ({
            ...base,
            id,
            saleId: i === 5 ? saleB : saleA,
            ...(i === 6 ? { status: "cancelled" as const } : {}),
            lotNumber: i + 1,
            title: `Lot ${i + 1}`,
          })),
        );
        await tx.insert(atgAuctionLink).values([
          { saleId: saleA, atgAuctionId: "atg-a", remoteStatus: "closed", closedAt: t },
          { saleId: saleB, atgAuctionId: "atg-b", remoteStatus: "published", publishedAt: t },
        ]);
        await tx.insert(atgLotLink).values([
          // Sold by flag, with a hammer.
          {
            lotId: lotIds[0],
            saleId: saleA,
            atgLotId: "l1",
            imageNames: [],
            sold: true,
            status: "4",
            hammerPrice: "9200.00",
          },
          // Sold by status alone: the flag has not been set.
          {
            lotId: lotIds[1],
            saleId: saleA,
            atgLotId: "l2",
            imageNames: [],
            sold: false,
            status: "4",
            hammerPrice: "500.00",
          },
          // Ended without a sale; any stale hammer is not reported.
          {
            lotId: lotIds[2],
            saleId: saleA,
            atgLotId: "l3",
            imageNames: [],
            sold: false,
            status: "2",
            hammerPrice: "1.00",
          },
          // Still open.
          {
            lotId: lotIds[3],
            saleId: saleA,
            atgLotId: "l4",
            imageNames: [],
            sold: false,
            status: "1",
          },
          // Never polled.
          { lotId: lotIds[4], saleId: saleA, atgLotId: "l5", imageNames: [] },
          // The seventh lot is withdrawn: it keeps its ATG link but is not one of the sale's lots.
          {
            lotId: lotIds[6],
            saleId: saleA,
            atgLotId: "l7",
            imageNames: [],
            sold: true,
            status: "4",
            hammerPrice: "7.00",
          },
          {
            lotId: lotIds[5],
            saleId: saleB,
            atgLotId: "l6",
            imageNames: [],
            sold: false,
            status: "2",
          },
        ]);

        const reader = new DrizzleAtgLinkReader(tx as unknown as Database);
        const owned = await reader.getSaleOwnerships([saleA, saleB]);
        expect(owned.get(saleA)).toMatchObject({
          atgLotCount: 5,
          atgEndedLotCount: 3,
          atgSoldLotCount: 2,
        });
        expect(owned.get(saleB)).toMatchObject({
          atgLotCount: 1,
          atgEndedLotCount: 1,
          atgSoldLotCount: 0,
        });
        expect((await reader.getSaleSellingSummaries([saleA])).get(saleA)?.soldLotCount).toBe(2);
        expect((await reader.getSaleView(saleA))?.saleEndsAt).toBe(times.endTime.toISOString());
        expect((await reader.getSaleView(saleA))?.sellingPlatform).toBe("atg");
        expect((await reader.getLotAtgState(lotIds[1])).sold).toBe(true);

        const results = await reader.getLotResults([saleA, saleB]);
        expect(results.get(lotIds[0])).toEqual({ outcome: "sold", hammerPrice: "9200.00" });
        expect(results.get(lotIds[1])).toEqual({ outcome: "sold", hammerPrice: "500.00" });
        expect(results.get(lotIds[2])).toEqual({ outcome: "not_sold", hammerPrice: null });
        expect(results.get(lotIds[3])).toEqual({ outcome: "open", hammerPrice: null });
        expect(results.get(lotIds[4])).toEqual({ outcome: "open", hammerPrice: null });
        expect(results.get(lotIds[5])).toEqual({ outcome: "not_sold", hammerPrice: null });
        expect((await reader.getLotResults([])).size).toBe(0);
        throw rollback;
      });
    } catch (err) {
      if (err !== rollback) throw err;
    }
  });
});
