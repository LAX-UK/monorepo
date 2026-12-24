import { type Database, createDb } from "@auction/db";
import { legalEntity, sale, user } from "@auction/db/schema";
import { describe, expect, it } from "vitest";
import { DrizzleSaleRepository } from "./drizzle-sale.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

const SELLER = "list-order-seller";
const ENTITY = "5c7c0000-0000-4000-8000-000000000001";
const id = (n: number) => `5c7d0000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe.skipIf(!HAS_DB)("sales list order (integration)", () => {
  it("pages sales with equal sort values in a stable order", async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL required");
    const db = createDb(databaseUrl);
    const rollback = new Error("rollback_list_order");
    const at = new Date("2091-01-10T18:00:00Z");
    const hour = 3_600_000;

    try {
      await db.transaction(async (tx) => {
        await tx.insert(user).values({
          id: SELLER,
          name: "Seller",
          email: "list-order@integration.test",
          emailVerified: true,
          createdAt: at,
          updatedAt: at,
        });
        await tx.insert(legalEntity).values({
          id: ENTITY,
          displayName: "Gallery",
          kind: "organisation",
          subkind: "gallery",
          createdByUserId: SELLER,
          status: "approved",
          createdAt: at,
          updatedAt: at,
        });
        // Four sales share one start time, one end time and one creation time.
        const row = (n: number, startHours: number) => ({
          id: id(n),
          title: `Order ${n}`,
          status: "scheduled" as const,
          deliveryMode: "online" as const,
          startTime: new Date(at.getTime() + startHours * hour),
          endTime: new Date(at.getTime() + 48 * hour),
          createdAt: at,
          createdByLegalEntityId: ENTITY,
        });
        await tx.insert(sale).values([row(1, 1), row(2, 1), row(3, 1), row(4, 1), row(5, 2)]);

        const sales = new DrizzleSaleRepository(tx as unknown as Database);
        const saleIds = [1, 2, 3, 4, 5].map(id);
        const page = async (sort: "startDesc" | "startAsc" | "endAsc", offset: number) =>
          (await sales.list({ saleIds, sort, limit: 2, offset })).map((s) => s.id);
        const all = async (sort: "startDesc" | "startAsc" | "endAsc") => [
          ...(await page(sort, 0)),
          ...(await page(sort, 2)),
          ...(await page(sort, 4)),
        ];

        // Ties break on id in the sort's direction, so pages never repeat or skip a sale.
        expect(await all("startDesc")).toEqual([id(5), id(4), id(3), id(2), id(1)]);
        expect(await all("startAsc")).toEqual([id(1), id(2), id(3), id(4), id(5)]);
        // Every sale ends together: the order is the id alone.
        expect(await all("endAsc")).toEqual([id(1), id(2), id(3), id(4), id(5)]);
        throw rollback;
      });
    } catch (err) {
      if (err !== rollback) throw err;
    }
  });
});
