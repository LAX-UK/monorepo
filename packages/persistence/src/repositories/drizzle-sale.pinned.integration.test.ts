import { type Database, createDb } from "@auction/db";
import { legalEntity, sale, user } from "@auction/db/schema";
import { isNotNull } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { DrizzleSaleRepository } from "./drizzle-sale.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

const SELLER = "pinned-list-seller";
const ENTITY = "5c7a0000-0000-4000-8000-000000000001";
const id = (n: number) => `5c7b0000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe.skipIf(!HAS_DB)("pinned sales list (integration)", () => {
  it("lists only pinned, scheduled or live sales, in pin order", async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL required");
    const db = createDb(databaseUrl);
    const rollback = new Error("rollback_pinned_list");
    const at = new Date("2090-12-13T18:00:00Z");
    const hour = 3_600_000;

    try {
      await db.transaction(async (tx) => {
        // Other test files may hold pins in the shared database; this transaction is rolled back.
        await tx.update(sale).set({ homePinOrder: null }).where(isNotNull(sale.homePinOrder));
        await tx.insert(user).values({
          id: SELLER,
          name: "Seller",
          email: "pinned-list@integration.test",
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
        const row = (
          n: number,
          status: "draft" | "scheduled" | "active" | "ended",
          homePinOrder: number | null,
        ) => ({
          id: id(n),
          title: `Pinned ${n}`,
          status,
          homePinOrder,
          deliveryMode: "online" as const,
          startTime: new Date(at.getTime() + hour),
          endTime: new Date(at.getTime() + 2 * hour),
          createdByLegalEntityId: ENTITY,
        });
        await tx
          .insert(sale)
          .values([
            row(1, "scheduled", 3),
            row(2, "active", 1),
            row(3, "active", 2),
            row(4, "active", null),
            row(5, "draft", null),
          ]);

        const sales = new DrizzleSaleRepository(tx as unknown as Database);
        const listed = async (statuses: ("scheduled" | "active" | "ended" | "draft")[]) =>
          (await sales.list({ statuses, pinnedOnly: true, limit: 3, offset: 0 })).map((s) => s.id);

        // Pin order, not start, creation or title; the unpinned sale is left out.
        expect(await listed(["scheduled", "active"])).toEqual([id(2), id(3), id(1)]);
        // The status filter still applies to a pinned sale.
        expect(await listed(["active"])).toEqual([id(2), id(3)]);
        expect(await listed(["ended"])).toEqual([]);
        // An empty status list matches nothing.
        expect(await sales.list({ statuses: [], limit: 3, offset: 0 })).toEqual([]);
        throw rollback;
      });
    } catch (err) {
      if (err !== rollback) throw err;
    }
  });
});
