import { type Database, createDb } from "@auction/db";
import {
  BID_CEILING_DEFAULT_SETTING_KEY,
  atgAuctionLink,
  atgLotLink,
  bidBiddingSetting,
  category,
  legalEntity,
  lot,
  sale,
  saleCategories,
  user,
} from "@auction/db/schema";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { DrizzleAdminSaleReadinessReader } from "./drizzle-admin-sale-readiness.reader.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
// Each test counts against what the database already holds. One snapshot for the whole transaction
// keeps sales that other test files commit meanwhile out of the before and after reads.
const SNAPSHOT = { isolationLevel: "repeatable read" } as const;
const SELLER = "sale-readiness-atg-seller";
const ENTITY = "5c1a0000-0000-4000-8000-000000000001";
const uuid = (kind: string, n: number) =>
  `5c1${kind}0000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const ids = {
  laxDraft: uuid("a", 1),
  laxLive: uuid("a", 2),
  atgLive: uuid("a", 3),
  atgUpcoming: uuid("a", 4),
  atgClosed: uuid("a", 5),
} as const;

describe.skipIf(!HAS_DB)("dashboard sale readiness reads the state staff see (integration)", () => {
  it("lists a sale on ATG as live or upcoming, with no draft lots, and leaves out a closed one", async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL required");
    const db = createDb(databaseUrl);
    const rollback = new Error("rollback_sale_readiness_atg");
    const now = new Date();
    const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);
    const seededAt = new Date("2026-10-01T00:00:00Z");

    try {
      await db.transaction(async (tx) => {
        const reader = new DrizzleAdminSaleReadinessReader(tx as unknown as Database, () => now);
        const liveBefore = (await reader.countListedSales()).live;
        await tx.insert(user).values({
          id: SELLER,
          name: "Seller",
          email: "sale-readiness-atg@integration.test",
          emailVerified: true,
          createdAt: seededAt,
          updatedAt: seededAt,
        });
        await tx.insert(legalEntity).values({
          id: ENTITY,
          displayName: "Gallery",
          kind: "organisation",
          subkind: "gallery",
          createdByUserId: SELLER,
          status: "approved",
          createdAt: seededAt,
          updatedAt: seededAt,
        });
        const row = (id: string, status: "draft" | "active", start: Date, end: Date) => ({
          id,
          title: `SRA ${id.slice(-2)}`,
          status,
          deliveryMode: "online" as const,
          startTime: start,
          endTime: end,
          createdByLegalEntityId: ENTITY,
        });
        await tx
          .insert(sale)
          .values([
            row(ids.laxDraft, "draft", at(DAY), at(2 * DAY)),
            row(ids.laxLive, "active", at(-2 * HOUR), at(2 * HOUR)),
            row(ids.atgLive, "draft", at(-2 * HOUR), at(2 * HOUR)),
            row(ids.atgUpcoming, "draft", at(DAY), at(2 * DAY)),
            row(ids.atgClosed, "draft", at(-3 * DAY), at(-2 * DAY)),
          ]);
        const lotRow = (n: number, saleId: string) => ({
          id: uuid("b", n),
          saleId,
          lotNumber: 1,
          title: `Lot ${n}`,
          sellerLegalEntityId: ENTITY,
          auctionType: "english" as const,
          startingPrice: "100",
          currentPrice: "100",
          status: "draft" as const,
          startTime: at(-3 * DAY),
          endTime: at(-2 * DAY),
        });
        await tx
          .insert(lot)
          .values([
            lotRow(1, ids.laxDraft),
            lotRow(3, ids.atgLive),
            lotRow(4, ids.atgUpcoming),
            lotRow(5, ids.atgClosed),
          ]);
        await tx.insert(atgAuctionLink).values(
          (
            [
              [ids.atgLive, "published", null],
              [ids.atgUpcoming, "published", null],
              [ids.atgClosed, "closed", at(-DAY)],
            ] as const
          ).map(([saleId, remoteStatus, closedAt]) => ({
            saleId,
            atgAuctionId: `atg-${saleId.slice(-2)}`,
            remoteStatus,
            distribution: "public_marketplace" as const,
            closedAt,
          })),
        );
        await tx.insert(atgLotLink).values(
          [3, 4, 5].map((n) => ({
            lotId: uuid("b", n),
            saleId: [ids.atgLive, ids.atgUpcoming, ids.atgClosed][n - 3] as string,
            atgLotId: `atg-lot-${n}`,
            sold: n === 5,
            hammerPrice: n === 5 ? "500.00" : null,
          })),
        );

        const ours = new Set<string>(Object.values(ids));
        const listed = (await reader.listUpcomingAndLiveSales(100)).filter((r) =>
          ours.has(r.saleId),
        );
        const byId = new Map(listed.map((r) => [r.saleId, r]));

        expect([...byId.keys()].sort()).toEqual(
          [ids.laxDraft, ids.laxLive, ids.atgLive, ids.atgUpcoming].sort(),
        );
        expect(byId.get(ids.laxDraft)).toMatchObject({
          staffBucket: "draft",
          atgOwned: false,
          lotsDraft: 1,
        });
        expect(byId.get(ids.laxLive)).toMatchObject({ staffBucket: "live", atgOwned: false });
        expect(byId.get(ids.atgLive)).toMatchObject({ staffBucket: "live", atgOwned: true });
        expect(byId.get(ids.atgUpcoming)).toMatchObject({
          staffBucket: "upcoming",
          atgOwned: true,
        });
        // The live count agrees with the rows: a timed sale and a sale live on ATG, neither with a
        // saleroom session, both count; the sale ATG has closed does not.
        expect((await reader.countListedSales()).live - liveBefore).toBe(2);
        throw rollback;
      }, SNAPSHOT);
    } catch (error) {
      if (error !== rollback) throw error;
    }
  });

  it("counts and filters by department in the database, leaving out test, closed and old sales", async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL required");
    const db = createDb(databaseUrl);
    const rollback = new Error("rollback_sale_readiness_counts");
    const now = new Date();
    const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);
    const seededAt = new Date("2026-10-01T00:00:00Z");
    const seller = "sale-readiness-count-seller";
    const entity = "5c1c0000-0000-4000-8000-000000000001";
    const departments = ["watches-clocks", "paintings"];
    const countIds = {
      liveWatches: uuid("c", 1),
      liveNoDepartment: uuid("c", 2),
      upcomingWatches: uuid("c", 3),
      upcomingPaintings: uuid("c", 4),
      draftWatches: uuid("c", 5),
      testLive: uuid("c", 6),
      ended: uuid("c", 7),
      tooOld: uuid("c", 8),
    } as const;

    try {
      await db.transaction(async (tx) => {
        const reader = new DrizzleAdminSaleReadinessReader(
          tx as unknown as Database,
          () => now,
          departments,
        );
        // Whatever the database already holds is the baseline; only this test's sales are the delta.
        const before = await reader.countListedSales();
        const beforeBy = (slug: string | null) =>
          before.departments.find((entry) => entry.department === slug)?.count ?? 0;

        await tx.insert(user).values({
          id: seller,
          name: "Seller",
          email: "sale-readiness-counts@integration.test",
          emailVerified: true,
          createdAt: seededAt,
          updatedAt: seededAt,
        });
        await tx.insert(legalEntity).values({
          id: entity,
          displayName: "Gallery",
          kind: "organisation",
          subkind: "gallery",
          createdByUserId: seller,
          status: "approved",
          createdAt: seededAt,
          updatedAt: seededAt,
        });
        const categories = await tx
          .insert(category)
          .values(departments.map((slug) => ({ name: slug, slug })))
          .onConflictDoUpdate({ target: category.slug, set: { slug: sql`category.slug` } })
          .returning({ id: category.id, slug: category.slug });
        const categoryOf = (slug: string) => categories.find((c) => c.slug === slug)?.id as string;

        const row = (
          id: string,
          status: "draft" | "scheduled" | "active" | "ended",
          start: Date,
          end: Date,
          isTest = false,
        ) => ({
          id,
          title: `SRC ${id.slice(-2)}`,
          status,
          deliveryMode: "online" as const,
          startTime: start,
          endTime: end,
          isTest,
          createdByLegalEntityId: entity,
        });
        await tx.insert(sale).values([
          // Timed sales that are live with no saleroom session at all still count as live.
          row(countIds.liveWatches, "active", at(-2 * HOUR), at(2 * HOUR)),
          row(countIds.liveNoDepartment, "active", at(-HOUR), at(3 * HOUR)),
          row(countIds.upcomingWatches, "scheduled", at(DAY), at(2 * DAY)),
          row(countIds.upcomingPaintings, "scheduled", at(2 * DAY), at(3 * DAY)),
          row(countIds.draftWatches, "draft", at(3 * DAY), at(4 * DAY)),
          row(countIds.testLive, "active", at(-2 * HOUR), at(2 * HOUR), true),
          row(countIds.ended, "ended", at(-2 * DAY), at(-DAY)),
          row(countIds.tooOld, "draft", at(-10 * DAY), at(-9 * DAY)),
        ]);
        await tx.insert(saleCategories).values(
          [
            [countIds.liveWatches, "watches-clocks"],
            [countIds.upcomingWatches, "watches-clocks"],
            [countIds.upcomingPaintings, "paintings"],
            [countIds.draftWatches, "watches-clocks"],
            [countIds.testLive, "watches-clocks"],
            [countIds.ended, "watches-clocks"],
            [countIds.tooOld, "watches-clocks"],
          ].map(([saleId, slug]) => ({
            saleId: saleId as string,
            categoryId: categoryOf(slug as string),
          })),
        );

        const after = await reader.countListedSales();
        const afterBy = (slug: string | null) =>
          after.departments.find((entry) => entry.department === slug)?.count ?? 0;
        // Watches: live, upcoming, draft. Paintings: upcoming. None: the live sale with no department.
        // The test sale, the ended sale and the sale older than the window are in no count.
        expect(afterBy("watches-clocks") - beforeBy("watches-clocks")).toBe(3);
        expect(afterBy("paintings") - beforeBy("paintings")).toBe(1);
        expect(afterBy(null) - beforeBy(null)).toBe(1);
        // Both live sales count, with no saleroom session; the test sale does not.
        expect(after.live - before.live).toBe(2);

        // The department filter and the limit apply in the database, live sales first.
        const ours = new Set<string>(Object.values(countIds));
        const watches = (await reader.listUpcomingAndLiveSales(100, "watches-clocks")).filter((r) =>
          ours.has(r.saleId),
        );
        expect(watches.map((r) => r.saleId)).toEqual([
          countIds.liveWatches,
          countIds.upcomingWatches,
          countIds.draftWatches,
        ]);
        const paintings = await reader.listUpcomingAndLiveSales(100, "paintings");
        expect(paintings.every((r) => r.department === "paintings")).toBe(true);
        expect(paintings.map((r) => r.saleId)).toContain(countIds.upcomingPaintings);
        const capped = await reader.listUpcomingAndLiveSales(1, "watches-clocks");
        expect(capped).toHaveLength(1);
        // Live first: a cap of one never drops a live sale for one that is coming up.
        expect(capped[0]?.staffBucket).toBe("live");
        const everyLive = (await reader.listUpcomingAndLiveSales(100)).filter(
          (r) => r.staffBucket === "live",
        );
        expect(everyLive).toHaveLength(after.live);
        const all = await reader.listUpcomingAndLiveSales(100);
        expect(all.map((r) => r.saleId)).not.toContain(countIds.testLive);
        expect(all.map((r) => r.saleId)).not.toContain(countIds.ended);
        expect(all.map((r) => r.saleId)).not.toContain(countIds.tooOld);
        throw rollback;
      }, SNAPSHOT);
    } catch (error) {
      if (error !== rollback) throw error;
    }
  });

  it("keeps a live sale listed and counted however long ago it started", async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL required");
    const db = createDb(databaseUrl);
    const rollback = new Error("rollback_sale_readiness_long_running");
    const now = new Date();
    const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);
    const seededAt = new Date("2026-10-01T00:00:00Z");
    const seller = "sale-readiness-long-seller";
    const entity = "5c1d0000-0000-4000-8000-000000000001";
    const longRunning = uuid("d", 1);

    try {
      await db.transaction(async (tx) => {
        const reader = new DrizzleAdminSaleReadinessReader(tx as unknown as Database, () => now);
        const liveBefore = (await reader.countListedSales()).live;
        await tx.insert(user).values({
          id: seller,
          name: "Seller",
          email: "sale-readiness-long@integration.test",
          emailVerified: true,
          createdAt: seededAt,
          updatedAt: seededAt,
        });
        await tx.insert(legalEntity).values({
          id: entity,
          displayName: "Gallery",
          kind: "organisation",
          subkind: "gallery",
          createdByUserId: seller,
          status: "approved",
          createdAt: seededAt,
          updatedAt: seededAt,
        });
        await tx.insert(sale).values({
          id: longRunning,
          title: "SRD 01",
          status: "active",
          deliveryMode: "online" as const,
          startTime: at(-10 * DAY),
          endTime: at(2 * DAY),
          createdByLegalEntityId: entity,
        });

        const rows = await reader.listUpcomingAndLiveSales(100);
        expect(rows.find((r) => r.saleId === longRunning)).toMatchObject({ staffBucket: "live" });
        expect((await reader.countListedSales()).live - liveBefore).toBe(1);
        throw rollback;
      }, SNAPSHOT);
    } catch (error) {
      if (error !== rollback) throw error;
    }
  });

  it("counts lots whose high estimate is above a tenth of their effective bid ceiling", async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL required");
    const db = createDb(databaseUrl);
    const rollback = new Error("rollback_sale_readiness_ceiling");
    const now = new Date();
    const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);
    const seededAt = new Date("2026-10-01T00:00:00Z");
    const seller = "sale-readiness-ceiling-seller";
    const entity = "5c1e0000-0000-4000-8000-000000000001";
    const plainSale = uuid("e", 1);
    const raisedSale = uuid("e", 2);

    try {
      await db.transaction(async (tx) => {
        const reader = new DrizzleAdminSaleReadinessReader(tx as unknown as Database, () => now);
        // The platform default is £100,000,000 whatever other tests left it at.
        await tx
          .update(bidBiddingSetting)
          .set({ value: "100000000.00" })
          .where(eq(bidBiddingSetting.key, BID_CEILING_DEFAULT_SETTING_KEY));
        await tx.insert(user).values({
          id: seller,
          name: "Seller",
          email: "sale-readiness-ceiling@integration.test",
          emailVerified: true,
          createdAt: seededAt,
          updatedAt: seededAt,
        });
        await tx.insert(legalEntity).values({
          id: entity,
          displayName: "Gallery",
          kind: "organisation",
          subkind: "gallery",
          createdByUserId: seller,
          status: "approved",
          createdAt: seededAt,
          updatedAt: seededAt,
        });
        const saleRow = (id: string, bidCeiling: string | null) => ({
          id,
          title: `SRE ${id.slice(-2)}`,
          status: "draft" as const,
          deliveryMode: "online" as const,
          startTime: at(DAY),
          endTime: at(2 * DAY),
          createdByLegalEntityId: entity,
          bidCeiling,
        });
        await tx
          .insert(sale)
          .values([saleRow(plainSale, null), saleRow(raisedSale, "400000000.00")]);
        const lotRow = (
          n: number,
          saleId: string,
          estimateHigh: string | null,
          bidCeiling: string | null = null,
        ) => ({
          id: uuid("f", n),
          saleId,
          lotNumber: n,
          title: `Lot ${n}`,
          sellerLegalEntityId: entity,
          auctionType: "english" as const,
          startingPrice: "100",
          currentPrice: "100",
          status: "draft" as const,
          startTime: at(DAY),
          endTime: at(2 * DAY),
          bidCeiling,
          marketingDetails: estimateHigh
            ? { estimate: { low: "1.00", high: estimateHigh, currency: "GBP" } }
            : {},
        });
        await tx.insert(lot).values([
          // 20m x 10 is over the £100m default: flagged.
          lotRow(1, plainSale, "20000000.00"),
          // 10m x 10 is exactly the default: not above it.
          lotRow(2, plainSale, "10000000.00"),
          // Its own ceiling of £250m covers 20m x 10.
          lotRow(3, plainSale, "20000000.00", "250000000.00"),
          // No estimate: nothing to compare.
          lotRow(4, plainSale, null),
          // The sale's £400m ceiling covers 30m x 10, but not 50m x 10.
          lotRow(5, raisedSale, "30000000.00"),
          lotRow(6, raisedSale, "50000000.00"),
          // An estimate that is not an amount is left out, not an error.
          lotRow(7, raisedSale, "about 5m"),
        ]);

        const rows = await reader.listUpcomingAndLiveSales(100);
        expect(rows.find((r) => r.saleId === plainSale)?.lotsEstimateAboveCeiling).toBe(1);
        expect(rows.find((r) => r.saleId === raisedSale)?.lotsEstimateAboveCeiling).toBe(1);
        throw rollback;
      }, SNAPSHOT);
    } catch (error) {
      if (error !== rollback) throw error;
    }
  });
});
