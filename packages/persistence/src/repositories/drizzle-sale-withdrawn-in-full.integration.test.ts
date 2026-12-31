import { createDb } from "@auction/db";
import { legalEntity, lot, sale, user } from "@auction/db/schema";
import { describe, expect, it } from "vitest";
import { DrizzleSaleRepository } from "./drizzle-sale.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

const id = (n: number) => `c7e00000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ids = {
  user: "withdrawn-sale-seller",
  le: id(1),
  allWithdrawn: id(10),
  pastEndAllWithdrawn: id(11),
  stillOpen: id(12),
  partlyWithdrawn: id(13),
  noLots: id(14),
} as const;

describe.skipIf(!HAS_DB)("sales cancelled by withdrawal in sale lists (integration)", () => {
  it("leaves out only sales that are over with every lot withdrawn", async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL required");
    const db = createDb(databaseUrl);
    const rollback = new Error("rollback_withdrawn_sales");
    const t = new Date("2026-01-01T00:00:00Z");
    const past = new Date("2026-01-10T18:00:00Z");
    const future = new Date("2099-01-10T18:00:00Z");

    try {
      await db.transaction(async (tx) => {
        await tx.insert(user).values({
          id: ids.user,
          name: "Seller",
          email: "withdrawn-sale-seller@integration.test",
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
        const saleRow = (saleId: string, status: "ended" | "active", endTime: Date) => ({
          id: saleId,
          title: "Sale",
          status,
          startTime: t,
          endTime,
          createdByLegalEntityId: ids.le,
        });
        await tx
          .insert(sale)
          .values([
            saleRow(ids.allWithdrawn, "ended", past),
            saleRow(ids.pastEndAllWithdrawn, "active", past),
            saleRow(ids.stillOpen, "active", future),
            saleRow(ids.partlyWithdrawn, "ended", past),
            saleRow(ids.noLots, "ended", past),
          ]);
        const lotRow = (n: number, saleId: string, status: "ended" | "cancelled") => ({
          id: id(n),
          saleId,
          sellerLegalEntityId: ids.le,
          title: `Lot ${n}`,
          startingPrice: "100.00",
          currentPrice: "100.00",
          startTime: t,
          endTime: past,
          status,
          auctionType: "english" as const,
        });
        await tx
          .insert(lot)
          .values([
            lotRow(100, ids.allWithdrawn, "cancelled"),
            lotRow(101, ids.pastEndAllWithdrawn, "cancelled"),
            lotRow(102, ids.stillOpen, "cancelled"),
            lotRow(103, ids.partlyWithdrawn, "cancelled"),
            lotRow(104, ids.partlyWithdrawn, "ended"),
          ]);

        const sales = new DrizzleSaleRepository(tx as never);
        const saleIds = [
          ids.allWithdrawn,
          ids.pastEndAllWithdrawn,
          ids.stillOpen,
          ids.partlyWithdrawn,
          ids.noLots,
        ];
        const listed = await sales.list({
          saleIds,
          excludeCancelledByWithdrawal: true,
          limit: 10,
          offset: 0,
        });
        expect(listed.map((row) => row.id).sort()).toEqual(
          [ids.stillOpen, ids.partlyWithdrawn, ids.noLots].sort(),
        );
        expect(await sales.list({ saleIds, limit: 10, offset: 0 })).toHaveLength(5);
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
  });
});
