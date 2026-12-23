import { type Database, createDb } from "@auction/db";
import { legalEntity, lot, sale, user } from "@auction/db/schema";
import { resolvePublicLotListFilter } from "@auction/validators";
import { describe, expect, it } from "vitest";
import { DrizzleLotRepository } from "../drizzle-lot.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

const ids = {
  user: "lot-ids-seller",
  le: "b9e00000-0000-4000-8000-000000000001",
  publicSale: "b9e00000-0000-4000-8000-000000000010",
  draftSale: "b9e00000-0000-4000-8000-000000000020",
  publicLot: "b9e00000-0000-4000-8000-000000000011",
  draftSaleLot: "b9e00000-0000-4000-8000-000000000021",
  cancelledLot: "b9e00000-0000-4000-8000-000000000012",
  deletedLot: "b9e00000-0000-4000-8000-000000000013",
  otherPublicLot: "b9e00000-0000-4000-8000-000000000014",
} as const;

describe.skipIf(!HAS_DB)("a read of lots by id keeps the public rules (integration)", () => {
  it("returns only the public lot to an anonymous reader, and what staff rules allow to staff", async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL required");
    const db = createDb(databaseUrl);
    const rollback = new Error("rollback_lot_ids");
    const t = new Date("2026-10-01T00:00:00Z");
    const start = new Date("2026-10-20T10:00:00Z");
    const end = new Date("2026-10-31T18:00:00Z");

    try {
      await db.transaction(async (tx) => {
        await tx.insert(user).values({
          id: ids.user,
          name: "Seller",
          email: "lot-ids-seller@integration.test",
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
        const saleRow = (id: string, status: "active" | "draft") => ({
          id,
          title: status === "draft" ? "Draft sale" : "Public sale",
          status,
          isTest: false,
          startTime: start,
          endTime: end,
          createdByLegalEntityId: ids.le,
        });
        await tx
          .insert(sale)
          .values([saleRow(ids.publicSale, "active"), saleRow(ids.draftSale, "draft")]);
        const lotRow = (
          id: string,
          saleId: string,
          n: number,
          status: "active" | "cancelled",
          deletedAt: Date | null = null,
        ) => ({
          id,
          saleId,
          lotNumber: n,
          title: `Lot ${n}`,
          sellerLegalEntityId: ids.le,
          auctionType: "english" as const,
          startingPrice: "100",
          currentPrice: "100",
          status,
          startTime: start,
          endTime: end,
          deletedAt,
        });
        await tx
          .insert(lot)
          .values([
            lotRow(ids.publicLot, ids.publicSale, 1, "active"),
            lotRow(ids.cancelledLot, ids.publicSale, 2, "cancelled"),
            lotRow(ids.deletedLot, ids.publicSale, 3, "active", t),
            lotRow(ids.otherPublicLot, ids.publicSale, 4, "active"),
            lotRow(ids.draftSaleLot, ids.draftSale, 1, "active"),
          ]);

        const lots = new DrizzleLotRepository(tx as unknown as Database);
        const asked = [ids.publicLot, ids.draftSaleLot, ids.cancelledLot, ids.deletedLot];
        const read = async (over: Record<string, unknown>) =>
          (await lots.list({ ids: asked, limit: 100, offset: 0, ...over })).map((l) => l.id);

        // The public read, as the API builds it for an anonymous reader: the public statuses
        // (a withdrawn lot is not among them) and a public parent sale. Only the open lot of the
        // public sale comes back; the deleted lot and the ones not asked for never do.
        const publicRead = await read({
          ...resolvePublicLotListFilter({ viewerCanSeeNonPublic: false }),
          requirePublicParentSale: true,
        });
        expect(publicRead).toEqual([ids.publicLot]);

        // Staff keep the staff rules: the draft sale's lot and the withdrawn lot are found, a
        // deleted lot never is, and a lot that was not asked for is left out.
        const staffRead = await read(resolvePublicLotListFilter({ viewerCanSeeNonPublic: true }));
        expect([...staffRead].sort()).toEqual(
          [ids.publicLot, ids.draftSaleLot, ids.cancelledLot].sort(),
        );

        // An empty list of ids reads nothing rather than everything.
        expect((await lots.list({ ids: [], limit: 100, offset: 0 })).map((l) => l.id)).toEqual([]);
        throw rollback;
      });
    } catch (err) {
      if (err !== rollback) throw err;
    }
  });
});
