import { type Database, createDb } from "@auction/db";
import { atgAuctionLink, legalEntity, sale, user } from "@auction/db/schema";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { DrizzleAtgLinkReader } from "./drizzle-atg-link.reader.js";
import { DrizzleAtgSaleLinkWriter } from "./drizzle-atg-sale-link.writer.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("DrizzleAtgSaleLinkWriter (integration)", () => {
  const saleId = "a7c00000-0000-4000-8000-000000000011";
  const sellerUserId = "atg-link-seller";
  const sellerLeId = "a7c00000-0000-4000-8000-000000000012";
  const at = new Date("2026-10-14T09:00:00Z");

  it("keeps the sale page in every ATG state, creating the link row when missing", async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL required");
    const db = createDb(databaseUrl);
    const rollback = new Error("rollback_atg_sale_link_test");
    const t = new Date("2026-10-01T00:00:00Z");

    try {
      await db.transaction(async (tx) => {
        await tx.insert(user).values({
          id: sellerUserId,
          name: "Seller",
          email: "atg-link-seller@integration.test",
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
          title: "ATG link sale",
          startTime: new Date("2026-10-20T10:00:00Z"),
          endTime: new Date("2026-11-01T18:00:00Z"),
          createdByLegalEntityId: sellerLeId,
        });
        const txDb = tx as unknown as Database;
        const writer = new DrizzleAtgSaleLinkWriter(txDb);
        const reader = new DrizzleAtgLinkReader(txDb);
        const page = "https://auctions.lax.bid/auctions/9846/laxc10004";

        expect((await reader.getSaleView(saleId))?.whiteLabelUrl).toBeNull();

        await writer.saveWhiteLabelUrl(saleId, page, "staff-1", at);
        expect(await reader.getSaleView(saleId)).toMatchObject({ whiteLabelUrl: page });
        expect((await reader.getSaleOwnership(saleId))?.atgWhiteLabelUrl).toBe(page);

        // Still allowed once the auction is published.
        await tx
          .update(atgAuctionLink)
          .set({ atgAuctionId: "atg-a", remoteStatus: "published" })
          .where(eq(atgAuctionLink.saleId, saleId));
        const other = `${page}-b`;
        await writer.saveWhiteLabelUrl(saleId, other, "staff-2", at);
        expect((await reader.getSaleView(saleId))?.whiteLabelUrl).toBe(other);

        await writer.saveWhiteLabelUrl(saleId, null, "staff-2", at);
        expect((await reader.getSaleView(saleId))?.whiteLabelUrl).toBeNull();
        throw rollback;
      });
    } catch (err) {
      if (err !== rollback) throw err;
    }
  });
});
