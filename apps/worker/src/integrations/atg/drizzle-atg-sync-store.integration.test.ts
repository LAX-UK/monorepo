import { type Database, createDb } from "@auction/db";
import {
  artistProfile,
  atgAuctionLink,
  atgLotLink,
  domainEvent,
  legalEntity,
  lot,
  sale,
  user,
} from "@auction/db/schema";
import { and, asc, eq, inArray } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { WorkerDomainEventPublisher } from "../../lib/domain-event-publisher.js";
import { WorkerDomainEventSink } from "../../lib/worker-domain-event-sink.js";
import { DrizzleAtgSyncStore } from "./drizzle-atg-sync-store.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

const saleId = "a7a00000-0000-4000-8000-000000000001";
const sellerUserId = "atg-store-seller";
const sellerLeId = "a7a00000-0000-4000-8000-000000000002";
const lotIds = [
  "a7a00000-0000-4000-8000-000000000011",
  "a7a00000-0000-4000-8000-000000000012",
  "a7a00000-0000-4000-8000-000000000013",
  "a7a00000-0000-4000-8000-000000000014",
] as const;

async function withSeededSale(run: (store: DrizzleAtgSyncStore, db: Database) => Promise<void>) {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL required");
  const db = createDb(databaseUrl);
  const rollback = new Error("rollback_atg_store_test");
  const t = new Date("2026-10-01T00:00:00Z");
  try {
    await db.transaction(async (tx) => {
      await tx.insert(user).values({
        id: sellerUserId,
        name: "Seller",
        email: "atg-store-seller@integration.test",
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
        // ATG takes one flat premium per auction; this sale charges 25%.
        buyerPremiumRate: "0.25",
        startTime: new Date("2026-10-20T10:00:00Z"),
        endTime: new Date("2026-11-01T18:00:00Z"),
        createdByLegalEntityId: sellerLeId,
        createdAt: t,
        updatedAt: t,
      });
      const base = {
        saleId,
        sellerLegalEntityId: sellerLeId,
        auctionType: "english" as const,
        startingPrice: "100",
        currentPrice: "100",
        startTime: new Date("2026-10-20T10:00:00Z"),
        endTime: new Date("2026-11-01T18:00:00Z"),
        createdAt: t,
        updatedAt: t,
      };
      await tx.insert(lot).values([
        { ...base, id: lotIds[0], lotNumber: 2, title: "Second" },
        { ...base, id: lotIds[1], lotNumber: 1, title: "First" },
        { ...base, id: lotIds[2], lotNumber: 3, title: "Deleted", deletedAt: t },
        { ...base, id: lotIds[3], lotNumber: 4, title: "Cancelled", status: "cancelled" as const },
      ]);
      const txDb = tx as unknown as Database;
      const events = new WorkerDomainEventSink(
        new WorkerDomainEventPublisher({ publishValidateMode: "enforce" }),
        txDb,
      );
      await run(new DrizzleAtgSyncStore(txDb, events), txDb);
      throw rollback;
    });
  } catch (err) {
    if (err !== rollback) throw err;
  }
}

async function listingEvents(db: Database) {
  return db
    .select({
      type: domainEvent.eventType,
      aggregateId: domainEvent.aggregateId,
      payload: domainEvent.payload,
    })
    .from(domainEvent)
    .where(
      and(
        inArray(domainEvent.aggregateId, [saleId, ...lotIds]),
        inArray(domainEvent.eventType, ["sale.partner_listed", "lot.partner_listed"]),
      ),
    )
    .orderBy(asc(domainEvent.id));
}

function linkOf(lotId: string, atgLotId: string) {
  return { lotId, saleId, atgLotId, payloadHash: "p", lockedFieldsHash: "l" };
}

async function publishOnAtg(
  db: Database,
  distribution: "public_marketplace" | "private_test" = "public_marketplace",
) {
  await db
    .insert(atgAuctionLink)
    .values({ saleId, atgAuctionId: "atg-1", remoteStatus: "published", distribution });
}

describe.skipIf(!HAS_DB)("DrizzleAtgSyncStore listing events (integration)", () => {
  it("records a public listing once, then each lot that joins it", async () => {
    await withSeededSale(async (store, db) => {
      await publishOnAtg(db);
      await store.insertLotLink(linkOf(lotIds[0], "atg-lot-1"));
      expect(await listingEvents(db)).toEqual([]);

      await store.recordSaleListing(saleId);
      await store.recordSaleListing(saleId);
      await store.insertLotLink(linkOf(lotIds[1], "atg-lot-2"));
      // A lot relinked after a removal is not news twice.
      await store.deleteLotLink(lotIds[1]);
      await store.insertLotLink(linkOf(lotIds[1], "atg-lot-3"));
      await store.recordSaleListing(saleId);

      expect(await listingEvents(db)).toEqual([
        {
          type: "sale.partner_listed",
          aggregateId: saleId,
          payload: { saleId, announce: true, lotCount: 1 },
        },
        { type: "lot.partner_listed", aggregateId: lotIds[1], payload: { saleId } },
      ]);
    });
  });

  it("records nothing for a private test auction, a test sale or an unpublished one", async () => {
    await withSeededSale(async (store, db) => {
      await publishOnAtg(db, "private_test");
      await store.recordSaleListing(saleId);
      await db
        .update(atgAuctionLink)
        .set({ distribution: "public_marketplace" })
        .where(eq(atgAuctionLink.saleId, saleId));
      await db.update(sale).set({ isTest: true }).where(eq(sale.id, saleId));
      await store.recordSaleListing(saleId);
      await db.update(sale).set({ isTest: false }).where(eq(sale.id, saleId));
      await db
        .update(atgAuctionLink)
        .set({ remoteStatus: "created" })
        .where(eq(atgAuctionLink.saleId, saleId));
      await store.recordSaleListing(saleId);
      await store.insertLotLink(linkOf(lotIds[0], "atg-lot-1"));

      expect(await listingEvents(db)).toEqual([]);
    });
  });
});

describe.skipIf(!HAS_DB)("DrizzleAtgSyncStore (integration)", () => {
  it("loads non-deleted, non-cancelled lots in lot-number order", async () => {
    await withSeededSale(async (store, db) => {
      const snapshot = await store.loadSale(saleId);
      expect(snapshot?.lots.map((l) => l.title)).toEqual(["First", "Second"]);
      expect(snapshot?.buyerPremiumRate).toBe("0.2500");
      expect(snapshot?.cancelled).toBe(false);
      expect(snapshot?.atgSettings).toEqual({ auctionType: "Timed", distribution: "private_test" });

      await db
        .insert(atgAuctionLink)
        .values({ saleId, auctionType: "Live", distribution: "public_marketplace" });
      expect((await store.loadSale(saleId))?.atgSettings).toEqual({
        auctionType: "Live",
        distribution: "public_marketplace",
      });

      await db.update(sale).set({ status: "cancelled" }).where(eq(sale.id, saleId));
      expect((await store.loadSale(saleId))?.cancelled).toBe(true);
    });
  });

  it("finds lot links across sales", async () => {
    await withSeededSale(async (store) => {
      expect(await store.findLotLinks([])).toEqual([]);
      await store.saveAuctionLink(saleId, { atgAuctionId: "atg-a", remoteStatus: "created" });
      await store.insertLotLink({
        lotId: lotIds[0],
        saleId,
        atgLotId: "atg-l1",
        payloadHash: "h",
        lockedFieldsHash: "l",
      });
      expect(await store.findLotLinks([lotIds[0], lotIds[1]])).toEqual([
        {
          lotId: lotIds[0],
          saleId,
          atgLotId: "atg-l1",
          imageNames: [],
          payloadHash: "h",
          lockedFieldsHash: "l",
          numberOfBids: 0,
          sold: false,
        },
      ]);
    });
  });

  it("upserts auction links and round-trips lot links and remote state", async () => {
    await withSeededSale(async (store, db) => {
      await store.saveAuctionLink(saleId, { lastError: "boom" });
      await store.saveAuctionLink(saleId, {
        atgAuctionId: "atg-a",
        remoteStatus: "published",
        lastError: null,
      });
      expect(await store.getAuctionLink(saleId)).toMatchObject({
        atgAuctionId: "atg-a",
        remoteStatus: "published",
      });

      await store.insertLotLink({
        lotId: lotIds[0],
        saleId,
        atgLotId: "atg-l1",
        payloadHash: "h1",
        lockedFieldsHash: "l1",
      });
      await store.updateLotLink(lotIds[0], { imageNames: ["1", "1-1"] });
      await store.applyRemoteLots(
        saleId,
        [
          {
            atgLotId: "atg-l1",
            lotNumber: "2",
            status: 2,
            sold: true,
            hammerPrice: 1500,
            currentMaxBid: 1500.5,
            numberOfBids: 7,
            winningBidderId: "bidder-1",
            endTimeUtc: null,
          },
        ],
        new Date("2026-11-01T18:05:00Z"),
      );

      expect(await store.getLotLink(lotIds[0])).toEqual({
        lotId: lotIds[0],
        saleId,
        atgLotId: "atg-l1",
        imageNames: ["1", "1-1"],
        payloadHash: "h1",
        lockedFieldsHash: "l1",
        numberOfBids: 7,
        sold: true,
      });
      const [row] = await db.select().from(atgLotLink).where(eq(atgLotLink.lotId, lotIds[0]));
      expect(row).toMatchObject({
        sold: true,
        hammerPrice: "1500.00",
        currentMaxBid: "1500.50",
        status: "2",
      });

      await store.deleteLotLink(lotIds[0]);
      expect(await store.listLotLinks(saleId)).toEqual([]);
    });
  });

  it("round-trips the stored auction read and its missing mark", async () => {
    await withSeededSale(async (store, db) => {
      const checkedAt = new Date("2026-11-01T18:05:00Z");
      const startsAt = new Date("2026-10-20T10:00:00Z");
      const endsAt = new Date("2026-11-01T18:00:00Z");
      await store.saveAuctionLink(saleId, { atgAuctionId: "atg-a", payloadHash: "h" });
      expect(await store.getAuctionLink(saleId)).toMatchObject({ remoteMissingAt: null });
      const [fresh] = await db
        .select()
        .from(atgAuctionLink)
        .where(eq(atgAuctionLink.saleId, saleId));
      expect(fresh).toMatchObject({
        remoteCheckedAt: null,
        remotePublished: null,
        remoteApproved: null,
        remoteStatusCode: null,
        remoteMissingAt: null,
        remoteStartsAt: null,
        remoteEndsAt: null,
      });

      await store.saveAuctionLink(saleId, {
        remoteCheckedAt: checkedAt,
        remotePublished: true,
        remoteApproved: false,
        remoteStatusCode: 3,
        remoteStartsAt: startsAt,
        remoteEndsAt: endsAt,
      });
      const [stored] = await db
        .select()
        .from(atgAuctionLink)
        .where(eq(atgAuctionLink.saleId, saleId));
      expect(stored).toMatchObject({
        remoteCheckedAt: checkedAt,
        remotePublished: true,
        remoteApproved: false,
        remoteStatusCode: 3,
        remoteStartsAt: startsAt,
        remoteEndsAt: endsAt,
      });

      await store.saveAuctionLink(saleId, { remoteMissingAt: checkedAt });
      expect((await store.getAuctionLink(saleId))?.remoteMissingAt).toEqual(checkedAt);
      await store.saveAuctionLink(saleId, { remoteMissingAt: null, remoteStartsAt: null });
      const [cleared] = await db
        .select()
        .from(atgAuctionLink)
        .where(eq(atgAuctionLink.saleId, saleId));
      expect(cleared).toMatchObject({
        remoteMissingAt: null,
        remoteStartsAt: null,
        remoteEndsAt: endsAt,
      });
    });
  });

  it("stores the approval time and lists pushed, unpublished links for the approval check", async () => {
    await withSeededSale(async (store) => {
      const approvedAt = new Date("2026-10-05T09:00:00Z");
      await store.saveAuctionLink(saleId, { atgAuctionId: "atg-a", remoteStatus: "created" });
      expect(await store.listActiveAuctionLinks(new Date("2026-09-30T00:00:00Z"))).toEqual([
        expect.objectContaining({ remoteStatus: "created", approvedAt: null }),
      ]);

      await store.saveAuctionLink(saleId, { approvedAt });

      expect((await store.getAuctionLink(saleId))?.approvedAt).toEqual(approvedAt);
    });
  });

  it("lists live and recently closed links only", async () => {
    await withSeededSale(async (store) => {
      await store.saveAuctionLink(saleId, {
        atgAuctionId: "atg-a",
        remoteStatus: "closed",
        closedAt: new Date("2026-10-01T00:00:00Z"),
      });
      expect(await store.listActiveAuctionLinks(new Date("2026-09-30T00:00:00Z"))).toHaveLength(1);
      expect(await store.listActiveAuctionLinks(new Date("2026-10-02T00:00:00Z"))).toHaveLength(0);
    });
  });

  it("detects sale edits, lot edits and soft-deleted linked lots after a sync", async () => {
    await withSeededSale(async (store, db) => {
      const syncedAt = new Date("2026-10-05T00:00:00Z");
      await store.saveAuctionLink(saleId, { atgAuctionId: "atg-a", remoteStatus: "created" });
      expect(await store.hasCatalogueChangesSince(saleId, syncedAt)).toBe(false);

      await db
        .update(lot)
        .set({ updatedAt: new Date("2026-10-06T00:00:00Z") })
        .where(eq(lot.id, lotIds[0]));
      expect(await store.hasCatalogueChangesSince(saleId, syncedAt)).toBe(true);

      const later = new Date("2026-10-07T00:00:00Z");
      await store.insertLotLink({
        lotId: lotIds[1],
        saleId,
        atgLotId: "atg-l2",
        payloadHash: "h",
        lockedFieldsHash: "l",
      });
      await db
        .update(lot)
        .set({ saleId: null, deletedAt: new Date("2026-10-08T00:00:00Z") })
        .where(eq(lot.id, lotIds[1]));
      expect(await store.hasCatalogueChangesSince(saleId, later)).toBe(true);
    });
  });

  it("detects artist edits on lots in the sale", async () => {
    await withSeededSale(async (store, db) => {
      const syncedAt = new Date("2026-10-05T00:00:00Z");
      const [artist] = await db
        .insert(artistProfile)
        .values({
          displayName: "Artist",
          slug: "atg-store-artist",
          createdAt: syncedAt,
          updatedAt: syncedAt,
        })
        .returning({ id: artistProfile.id });
      if (!artist) throw new Error("artist insert failed");
      await db.update(lot).set({ artistId: artist.id }).where(eq(lot.id, lotIds[0]));
      expect(await store.hasCatalogueChangesSince(saleId, new Date("2026-10-06T00:00:00Z"))).toBe(
        false,
      );

      await db
        .update(artistProfile)
        .set({ updatedAt: new Date("2026-10-07T00:00:00Z") })
        .where(eq(artistProfile.id, artist.id));
      expect(await store.hasCatalogueChangesSince(saleId, new Date("2026-10-06T00:00:00Z"))).toBe(
        true,
      );
    });
  });

  it("loads ownership state, counting sold ATG lots", async () => {
    await withSeededSale(async (store) => {
      expect(await store.loadOwnershipState(saleId)).toEqual({
        saleStatus: "draft",
        atgRemoteStatus: null,
        atgLinked: false,
        atgSoldLotCount: 0,
      });
      await store.saveAuctionLink(saleId, { atgAuctionId: "atg-a", remoteStatus: "closed" });
      await store.insertLotLink({
        lotId: lotIds[0],
        saleId,
        atgLotId: "atg-l1",
        payloadHash: "h",
        lockedFieldsHash: "l",
      });
      await store.applyRemoteLots(
        saleId,
        [
          {
            atgLotId: "atg-l1",
            lotNumber: "2",
            status: 3,
            sold: true,
            hammerPrice: 1500,
            currentMaxBid: 1500,
            numberOfBids: 4,
            winningBidderId: "b1",
            endTimeUtc: null,
          },
        ],
        new Date("2026-10-09T00:00:00Z"),
      );
      expect(await store.loadOwnershipState(saleId)).toMatchObject({
        atgRemoteStatus: "closed",
        atgLinked: true,
        atgSoldLotCount: 1,
      });
      expect(await store.loadOwnershipState("a7a00000-0000-4000-8000-0000000000ff")).toBeNull();
    });
  });

  it("stops listing links for soft-deleted sales", async () => {
    await withSeededSale(async (store, db) => {
      await store.saveAuctionLink(saleId, { atgAuctionId: "atg-a", remoteStatus: "published" });
      const since = new Date("2026-09-01T00:00:00Z");
      expect(await store.listActiveAuctionLinks(since)).toHaveLength(1);
      await db.update(sale).set({ deletedAt: new Date() }).where(eq(sale.id, saleId));
      expect(await store.listActiveAuctionLinks(since)).toHaveLength(0);
    });
  });
});
