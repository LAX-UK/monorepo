import { type Database, createDb } from "@auction/db";
import { legalEntity, lot, sale, user } from "@auction/db/schema";
import { describe, expect, it } from "vitest";
import { DrizzleLotRepository } from "./drizzle-lot.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

const ids = {
  user: "hammer-order-seller",
  buyer: "hammer-order-buyer",
  le: "c7c00000-0000-4000-8000-000000000001",
  sale: "c7c00000-0000-4000-8000-000000000010",
} as const;

const LOTS = 180;
const lotId = (n: number) => `c7c00000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe.skipIf(!HAS_DB)("ended sale read by hammer price (integration)", () => {
  it("returns a 180-lot sale's dearest lots first, even when they were catalogued first", async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL required");
    const db = createDb(databaseUrl);
    const rollback = new Error("rollback_hammer_order_test");
    const t = new Date("2026-03-01T00:00:00Z");
    const start = new Date("2026-03-02T10:00:00Z");
    const end = new Date("2026-03-10T18:00:00Z");

    try {
      await db.transaction(async (tx) => {
        await tx.insert(user).values(
          [ids.user, ids.buyer].map((id) => ({
            id,
            name: id,
            email: `${id}@integration.test`,
            emailVerified: true,
            createdAt: t,
            updatedAt: t,
          })),
        );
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
        await tx.insert(sale).values({
          id: ids.sale,
          title: "A large sale",
          status: "ended",
          startTime: start,
          endTime: end,
          createdByLegalEntityId: ids.le,
        });
        // Lot 1 and 2 are the sale's top prices and the oldest by `created_at`; the other 178
        // were catalogued after them, at prices from £100 to £1,780.
        const price = (n: number) => (n === 1 ? 60000 : n === 2 ? 45000 : (n - 2) * 10);
        await tx.insert(lot).values(
          Array.from({ length: LOTS }, (_, i) => {
            const n = i + 1;
            return {
              id: lotId(n),
              saleId: ids.sale,
              lotNumber: n,
              title: `Lot ${n}`,
              status: "ended" as const,
              winnerId: ids.buyer,
              sellerLegalEntityId: ids.le,
              auctionType: "english" as const,
              startingPrice: "10",
              currentPrice: String(price(n)),
              startTime: start,
              endTime: end,
              createdAt: new Date(t.getTime() + n * 1000),
            };
          }),
        );

        const lots = new DrizzleLotRepository(tx as unknown as Database);
        const page = (sort?: "hammerDesc") =>
          lots.list({ saleId: ids.sale, statuses: ["ended"], limit: 100, offset: 0, sort });

        // The API's default order is newest catalogued first: the top two never make the page.
        const byDefault = (await page()).map((l) => l.id);
        expect(byDefault).not.toContain(lotId(1));
        expect(byDefault).not.toContain(lotId(2));

        const byHammer = await page("hammerDesc");
        expect(byHammer).toHaveLength(100);
        expect(byHammer.slice(0, 3).map((l) => l.id)).toEqual([lotId(1), lotId(2), lotId(LOTS)]);
        throw rollback;
      });
    } catch (err) {
      if (err !== rollback) throw err;
    }
  });
});
