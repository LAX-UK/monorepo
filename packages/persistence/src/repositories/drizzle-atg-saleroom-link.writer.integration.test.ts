import { type Database, createDb } from "@auction/db";
import { atgAuctionLink, legalEntity, sale, user } from "@auction/db/schema";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { DrizzleAtgLinkReader } from "./drizzle-atg-link.reader.js";
import { DrizzleAtgSaleroomLinkWriter } from "./drizzle-atg-saleroom-link.writer.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const LINK = "https://www.the-saleroom.com/en-gb/auction-catalogues/lax/catalogue-1";

describe.skipIf(!HAS_DB)("DrizzleAtgSaleroomLinkWriter (integration)", () => {
  const saleId = "a7c00000-0000-4000-8000-000000000011";
  const sellerUserId = "atg-saleroom-seller";
  const sellerLeId = "a7c00000-0000-4000-8000-000000000012";
  const at = new Date("2026-11-28T09:00:00Z");

  it("creates the link row, reads the address back on the staff and public views, and clears it", async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL required");
    const db = createDb(databaseUrl);
    const rollback = new Error("rollback_atg_saleroom_test");
    const t = new Date("2026-10-01T00:00:00Z");

    try {
      await db.transaction(async (tx) => {
        await tx.insert(user).values({
          id: sellerUserId,
          name: "Seller",
          email: "atg-saleroom-seller@integration.test",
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
          title: "ATG saleroom sale",
          startTime: new Date("2026-11-29T18:00:00Z"),
          endTime: new Date("2026-12-13T19:00:00Z"),
          createdByLegalEntityId: sellerLeId,
        });
        const txDb = tx as unknown as Database;
        const writer = new DrizzleAtgSaleroomLinkWriter(txDb);
        const reader = new DrizzleAtgLinkReader(txDb);

        expect((await reader.getSaleView(saleId))?.saleroomUrl).toBeNull();

        await writer.saveSaleroomUrl(saleId, LINK, at);
        expect((await reader.getSaleView(saleId))?.saleroomUrl).toBe(LINK);
        expect((await reader.getSaleOwnership(saleId))?.atgSaleroomUrl).toBe(LINK);

        expect((await reader.getSaleOwnership(saleId))?.atgHasSyncError).toBe(false);
        await txDb
          .update(atgAuctionLink)
          .set({ lastError: "ATG holds different fees from LAX: Buyer's premium" })
          .where(eq(atgAuctionLink.saleId, saleId));
        expect((await reader.getSaleOwnership(saleId))?.atgHasSyncError).toBe(true);

        await writer.saveSaleroomUrl(saleId, null, at);
        expect((await reader.getSaleView(saleId))?.saleroomUrl).toBeNull();
        expect((await reader.getSaleOwnership(saleId))?.atgSaleroomUrl).toBeNull();
        throw rollback;
      });
    } catch (err) {
      if (err !== rollback) throw err;
    }
  });
});
