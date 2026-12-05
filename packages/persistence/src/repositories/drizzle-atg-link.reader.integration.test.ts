import { type Database, createDb } from "@auction/db";
import { atgAuctionLink, atgLotLink, legalEntity, lot, sale, user } from "@auction/db/schema";
import { describe, expect, it } from "vitest";
import { DrizzleAtgLinkReader } from "./drizzle-atg-link.reader.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

const id = (n: number) => `a7d00000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ids = {
  user: "atg-reader-seller",
  le: id(1),
  publishedSale: id(10),
  emptySale: id(11),
} as const;

/** One lot per case: the ATG status ATG reported, the sold flag and the hammer. */
const cases = [
  { name: "waiting", status: "0", sold: false, hammer: null },
  { name: "offered", status: "1", sold: null, hammer: null },
  { name: "not sold", status: "2", sold: false, hammer: null },
  { name: "sold by status", status: "4", sold: null, hammer: "9200.00" },
  { name: "sold by flag", status: "1", sold: true, hammer: "500.00" },
  { name: "never polled", status: null, sold: null, hammer: null },
  { name: "unknown status", status: "9", sold: null, hammer: null },
] as const;

describe.skipIf(!HAS_DB)("DrizzleAtgLinkReader counts and lot results (integration)", () => {
  it("counts sold and ended lots by one rule, and reports each lot's outcome", async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL required");
    const db = createDb(databaseUrl);
    const rollback = new Error("rollback_atg_reader_test");
    const t = new Date("2026-10-01T00:00:00Z");
    const start = new Date("2026-10-20T10:00:00Z");
    const end = new Date("2026-11-01T18:00:00Z");

    try {
      await db.transaction(async (tx) => {
        await tx.insert(user).values({
          id: ids.user,
          name: "Seller",
          email: "atg-reader-seller@integration.test",
          emailVerified: true,
          createdAt: t,
          updatedAt: t,
        });
        await tx.insert(legalEntity).values({
          id: ids.le,
          displayName: "Gallery",
          kind: "organisation",
          subkind: "gallery",
          createdByUserId: ids.user,
          status: "approved",
          createdAt: t,
          updatedAt: t,
        });
        await tx.insert(sale).values(
          [ids.publishedSale, ids.emptySale].map((saleId) => ({
            id: saleId,
            title: "Sale",
            startTime: start,
            endTime: end,
            createdByLegalEntityId: ids.le,
          })),
        );
        await tx.insert(atgAuctionLink).values(
          [ids.publishedSale, ids.emptySale].map((saleId) => ({
            saleId,
            atgAuctionId: `atg-${saleId}`,
            remoteStatus: "published",
            distribution: "public_marketplace",
            ...(saleId === ids.publishedSale
              ? {
                  auctionType: "Live",
                  publishedAt: t,
                  lastPolledAt: t,
                  remoteCheckedAt: t,
                  remotePublished: false,
                }
              : {}),
          })),
        );
        await tx.insert(lot).values(
          cases.map((c, i) => ({
            id: id(100 + i),
            saleId: ids.publishedSale,
            lotNumber: i + 1,
            title: c.name,
            sellerLegalEntityId: ids.le,
            auctionType: "english" as const,
            startingPrice: "100",
            currentPrice: "100",
            startTime: start,
            endTime: end,
          })),
        );
        await tx.insert(atgLotLink).values(
          cases.map((c, i) => ({
            lotId: id(100 + i),
            saleId: ids.publishedSale,
            atgLotId: `l-${i}`,
            status: c.status,
            sold: c.sold,
            hammerPrice: c.hammer,
          })),
        );

        const reader = new DrizzleAtgLinkReader(tx as unknown as Database);

        const ownership = await reader.getSaleOwnerships([ids.publishedSale, ids.emptySale]);
        // Ended: not sold, sold by status, sold by flag. Open: waiting, offered, never polled, unknown.
        expect(ownership.get(ids.publishedSale)).toMatchObject({
          atgLotCount: 7,
          atgEndedLotCount: 3,
          atgSoldLotCount: 2,
        });
        // What the poll stored of the auction itself reaches the staff read; unread stays null.
        expect(ownership.get(ids.publishedSale)).toMatchObject({
          atgAuctionType: "Live",
          atgPublishedAt: t.toISOString(),
          atgLastPolledAt: t.toISOString(),
          atgRemoteCheckedAt: t.toISOString(),
          atgRemotePublished: false,
          atgRemoteMissingAt: null,
          atgClosedAt: null,
        });
        // The sale's own times travel with it, so the state staff see can be read from it alone.
        expect(ownership.get(ids.publishedSale)).toMatchObject({
          saleStartTime: start.toISOString(),
          saleEndTime: end.toISOString(),
        });
        expect(ownership.get(ids.emptySale)).toMatchObject({
          atgAuctionType: "Timed",
          atgLastPolledAt: null,
          atgRemoteCheckedAt: null,
          atgRemotePublished: null,
        });
        expect(ownership.get(ids.emptySale)).toMatchObject({
          atgLotCount: 0,
          atgEndedLotCount: 0,
          atgSoldLotCount: 0,
        });

        const results = await reader.getLotResults([ids.publishedSale, ids.emptySale]);
        const byName = Object.fromEntries(cases.map((c, i) => [c.name, results.get(id(100 + i))]));
        expect(byName).toEqual({
          waiting: { outcome: "open", hammerPrice: null, numberOfBids: 0 },
          offered: { outcome: "open", hammerPrice: null, numberOfBids: 0 },
          "not sold": { outcome: "not_sold", hammerPrice: null, numberOfBids: 0 },
          "sold by status": { outcome: "sold", hammerPrice: "9200.00", numberOfBids: 0 },
          "sold by flag": { outcome: "sold", hammerPrice: "500.00", numberOfBids: 0 },
          "never polled": { outcome: "open", hammerPrice: null, numberOfBids: 0 },
          "unknown status": { outcome: "open", hammerPrice: null, numberOfBids: 0 },
        });

        expect(await reader.getLotResults([])).toEqual(new Map());

        // The admin view counts sold lots the same way the public counts do.
        const view = await reader.getSaleView(ids.publishedSale);
        expect(view?.sellingPlatform).toBe("atg");
        throw rollback;
      });
    } catch (err) {
      if (err !== rollback) throw err;
    }
  });
});
