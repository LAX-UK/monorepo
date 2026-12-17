import { randomUUID } from "node:crypto";
import { type Database, createDb } from "@auction/db";
import {
  artistProfile,
  category,
  legalEntity,
  lot,
  marketingEnquiry,
  marketingEnquiryLot,
  sale,
  saleCategories,
  user,
} from "@auction/db/schema";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { DrizzleEnquirableLotReader } from "./drizzle-enquirable-lot.reader.js";
import { DrizzleMarketingEnquiryRepository } from "./drizzle-marketing-enquiry.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

/** Runs in a transaction that is always rolled back. */
async function inRollback(run: (tx: Database) => Promise<void>) {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL required");
  const db = createDb(databaseUrl);
  const rollback = new Error("rollback_enquirable_lot_test");
  try {
    await db.transaction(async (tx) => {
      await run(tx as unknown as Database);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
}

type World = {
  tx: Database;
  sellerEntity: string;
  makeSale: (over?: Partial<typeof sale.$inferInsert>) => Promise<string>;
  makeLot: (saleId: string | null, over?: Partial<typeof lot.$inferInsert>) => Promise<string>;
};

async function seedWorld(tx: Database): Promise<World> {
  const now = new Date();
  const userId = `enquirable-${randomUUID().slice(0, 8)}`;
  await tx.insert(user).values({
    id: userId,
    name: "Seller",
    email: `${userId}@integration.test`,
    emailVerified: true,
    createdAt: now,
    updatedAt: now,
  });
  const sellerEntity = randomUUID();
  await tx.insert(legalEntity).values({
    id: sellerEntity,
    displayName: "Seller",
    kind: "individual",
    subkind: "private_collector",
    createdByUserId: userId,
    status: "approved",
    createdAt: now,
    updatedAt: now,
  });
  const makeSale: World["makeSale"] = async (over = {}) => {
    const [row] = await tx
      .insert(sale)
      .values({
        title: "Modern and Post-War Art",
        status: "ended",
        startTime: new Date("2026-10-01T10:00:00Z"),
        endTime: new Date("2026-10-10T10:00:00Z"),
        createdByLegalEntityId: sellerEntity,
        ...over,
      })
      .returning({ id: sale.id });
    return row?.id as string;
  };
  let nextNumber = 100;
  const makeLot: World["makeLot"] = async (saleId, over = {}) => {
    nextNumber += 1;
    const [row] = await tx
      .insert(lot)
      .values({
        saleId,
        lotNumber: nextNumber,
        title: "Untitled (Blue)",
        images: ["lots/blue.jpg", "lots/blue-2.jpg"],
        auctionType: "english",
        startingPrice: "100.00",
        currentPrice: "100.00",
        minBidIncrement: "10.00",
        startTime: new Date("2026-10-01T10:00:00Z"),
        endTime: new Date("2026-10-10T10:00:00Z"),
        status: "ended",
        sellerLegalEntityId: sellerEntity,
        marketingDetails: { estimate: { low: "2000", high: "3000.50", currency: "GBP" } },
        ...over,
      })
      .returning({ id: lot.id });
    return row?.id as string;
  };
  return { tx, sellerEntity, makeSale, makeLot };
}

async function categoryId(tx: Database, slug: string): Promise<string> {
  const [found] = await tx
    .select({ id: category.id })
    .from(category)
    .where(eq(category.slug, slug));
  if (found) return found.id;
  const [created] = await tx
    .insert(category)
    .values({ name: slug, slug })
    .returning({ id: category.id });
  return created?.id as string;
}

describe.skipIf(!HAS_DB)("enquirable lot reader (integration)", () => {
  it("loads an ended, unsold lot in a public sale as a snapshot, with the sale's department", async () => {
    await inRollback(async (tx) => {
      const w = await seedWorld(tx);
      const [artist] = await tx
        .insert(artistProfile)
        .values({ displayName: "Jane Doe", slug: `jane-doe-${randomUUID().slice(0, 8)}` })
        .returning({ id: artistProfile.id });
      const saleId = await w.makeSale();
      await tx.insert(saleCategories).values([
        { saleId, categoryId: await categoryId(tx, "not-a-department"), sortOrder: 0 },
        { saleId, categoryId: await categoryId(tx, "paintings"), sortOrder: 1 },
      ]);
      const lotId = await w.makeLot(saleId, { artistId: artist?.id as string, lotNumber: 12 });

      const found = await new DrizzleEnquirableLotReader(tx).findEnquirable(lotId);

      expect(found).toEqual({
        lotId,
        departmentSlug: "paintings",
        snapshot: {
          lotNumber: 12,
          title: "Untitled (Blue)",
          artistName: "Jane Doe",
          saleId,
          saleTitle: "Modern and Post-War Art",
          estimateLowMinor: 200_000,
          estimateHighMinor: 300_050,
          estimateCurrency: "GBP",
          picturePath: "lots/blue.jpg",
        },
      });
    });
  });

  it("has no department, estimate, artist or picture when the lot and sale have none", async () => {
    await inRollback(async (tx) => {
      const w = await seedWorld(tx);
      const lotId = await w.makeLot(await w.makeSale(), { images: [], marketingDetails: {} });
      const found = await new DrizzleEnquirableLotReader(tx).findEnquirable(lotId);
      expect(found?.departmentSlug).toBeNull();
      expect(found?.snapshot).toMatchObject({
        artistName: null,
        picturePath: null,
        estimateLowMinor: null,
        estimateHighMinor: null,
        estimateCurrency: null,
      });
    });
  });

  it("refuses every lot the page does not offer Enquire for", async () => {
    await inRollback(async (tx) => {
      const w = await seedWorld(tx);
      const reader = new DrizzleEnquirableLotReader(tx);
      const publicSale = await w.makeSale();
      const [winner] = await tx.select({ id: user.id }).from(user).limit(1);

      const refused: Record<string, string> = {
        live: await w.makeLot(publicSale, { status: "active" }),
        scheduled: await w.makeLot(publicSale, { status: "scheduled" }),
        draft: await w.makeLot(publicSale, { status: "draft" }),
        withdrawn: await w.makeLot(publicSale, { status: "cancelled" }),
        voided: await w.makeLot(publicSale, { status: "voided" }),
        sold: await w.makeLot(publicSale, { winnerId: winner?.id as string }),
        soldToEntity: await w.makeLot(publicSale, { buyerLegalEntityId: w.sellerEntity }),
        deleted: await w.makeLot(publicSale, { deletedAt: new Date() }),
        noSale: await w.makeLot(null),
        testSale: await w.makeLot(await w.makeSale({ isTest: true })),
        draftSale: await w.makeLot(await w.makeSale({ status: "draft" })),
        cancelledSale: await w.makeLot(await w.makeSale({ status: "cancelled" })),
        deletedSale: await w.makeLot(await w.makeSale({ deletedAt: new Date() })),
      };
      for (const [name, lotId] of Object.entries(refused)) {
        expect(await reader.findEnquirable(lotId), name).toBeNull();
      }
    });
  });

  it("refuses an unknown id and an id that is not a uuid", async () => {
    await inRollback(async (tx) => {
      const reader = new DrizzleEnquirableLotReader(tx);
      expect(await reader.findEnquirable(randomUUID())).toBeNull();
      expect(await reader.findEnquirable("not-a-uuid")).toBeNull();
    });
  });

  it("writes the snapshot with the enquiry, and keeps it when the lot is deleted", async () => {
    await inRollback(async (tx) => {
      const w = await seedWorld(tx);
      const saleId = await w.makeSale();
      const lotId = await w.makeLot(saleId, { lotNumber: 12 });
      const found = await new DrizzleEnquirableLotReader(tx).findEnquirable(lotId);
      expect(found).not.toBeNull();
      if (!found) return;

      const repo = new DrizzleMarketingEnquiryRepository(tx);
      const created = await repo.createInTransaction(tx, {
        intent: "lot",
        topic: "buying",
        name: "Test Sender",
        email: "sender@example.com",
        message: "About Lot 12, Untitled (Blue).",
        marketingOptIn: false,
        departmentSlug: "paintings",
        lot: { lotId: found.lotId, ...found.snapshot },
      });

      const detail = await repo.findByRef(created.reference);
      expect(detail?.intent).toBe("lot");
      expect(detail?.lot).toMatchObject({ lotId, ...found.snapshot });
      // The live state is read from the lot now, apart from the snapshot.
      expect(detail?.lot?.live).toMatchObject({ status: "ended", hasWinner: false });

      // A later edit to the lot never changes what the client asked about.
      await tx.update(lot).set({ title: "Renamed", lotNumber: 99 }).where(eq(lot.id, lotId));
      expect((await repo.findByRef(created.reference))?.lot).toMatchObject({
        title: "Untitled (Blue)",
        lotNumber: 12,
      });

      // A soft-deleted lot has no live state; the snapshot stays.
      await tx.update(lot).set({ deletedAt: new Date() }).where(eq(lot.id, lotId));
      expect((await repo.findByRef(created.reference))?.lot).toMatchObject({
        lotId,
        live: null,
        title: "Untitled (Blue)",
      });

      // Deleting the lot clears the live link and keeps the snapshot.
      await tx.delete(lot).where(eq(lot.id, lotId));
      expect((await repo.findByRef(created.reference))?.lot).toMatchObject({
        lotId: null,
        live: null,
        title: "Untitled (Blue)",
        saleTitle: "Modern and Post-War Art",
      });
    });
  });

  it("stores no lot row for an enquiry that is not about a lot, and removes it with the enquiry", async () => {
    await inRollback(async (tx) => {
      const repo = new DrizzleMarketingEnquiryRepository(tx);
      const created = await repo.createInTransaction(tx, {
        intent: "general",
        topic: "buying",
        name: "Test Sender",
        email: "sender@example.com",
        message: "A message that is long enough.",
        marketingOptIn: false,
      });
      expect((await repo.findByRef(created.reference))?.lot).toBeNull();
      const rows = await tx
        .select()
        .from(marketingEnquiryLot)
        .where(eq(marketingEnquiryLot.enquiryId, created.id));
      expect(rows).toHaveLength(0);
      await tx.delete(marketingEnquiry).where(eq(marketingEnquiry.id, created.id));
    });
  });
});
