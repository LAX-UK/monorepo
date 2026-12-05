import { type Database, createDb } from "@auction/db";
import { atgAuctionLink, atgLotLink, legalEntity, lot, sale, user } from "@auction/db/schema";
import { describe, expect, it } from "vitest";
import { DrizzleAdminSaleReadinessReader } from "./drizzle-admin-sale-readiness.reader.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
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
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
  });
});
