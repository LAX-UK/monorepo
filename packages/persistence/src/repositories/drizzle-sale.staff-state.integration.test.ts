import { type Database, createDb } from "@auction/db";
import { atgAuctionLink, atgLotLink, legalEntity, lot, sale, user } from "@auction/db/schema";
import { describe, expect, it } from "vitest";
import { DrizzleAtgHammerReader } from "./drizzle-atg-hammer.reader.js";
import { DrizzleLotRepository } from "./drizzle-lot.repository.js";
import { DrizzleSaleRepository } from "./drizzle-sale.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

// Far in the future, so the 12-month hammer window holds only this test's own rows: other test
// files share the database and commit their rows while this one runs.
const NOW = new Date("2090-12-13T18:00:00Z");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const at = (offsetMs: number) => new Date(NOW.getTime() + offsetMs);
const SINCE = at(-365 * DAY);

const SELLER = "staff-state-list-seller";
const ENTITY = "5b7a0000-0000-4000-8000-000000000001";
const uuid = (kind: string, n: number) =>
  `5b7${kind}0000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const ids = {
  laxLive: uuid("a", 1),
  laxEnded: uuid("a", 2),
  laxDraft: uuid("a", 3),
  atgLive: uuid("a", 4),
  atgUpcoming: uuid("a", 5),
  atgPrivateTest: uuid("a", 6),
  atgSold: uuid("a", 7),
  atgSoldLongAgo: uuid("a", 8),
  atgTestSale: uuid("a", 9),
} as const;

describe.skipIf(!HAS_DB)("staff state filters and ATG hammer (integration)", () => {
  it("lists, counts and totals by the state staff see", async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL required");
    const db = createDb(databaseUrl);
    const rollback = new Error("rollback_staff_state_list");
    const seededAt = new Date("2026-10-01T00:00:00Z");

    try {
      await db.transaction(async (tx) => {
        const conn = tx as unknown as Database;
        const sales = new DrizzleSaleRepository(conn);
        const lots = new DrizzleLotRepository(conn);
        const atgHammer = new DrizzleAtgHammerReader(conn);

        await tx.insert(user).values({
          id: SELLER,
          name: "Seller",
          email: "staff-state-list@integration.test",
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
        const row = (
          id: string,
          status: "draft" | "scheduled" | "active" | "ended",
          start: Date,
          end: Date,
          isTest = false,
        ) => ({
          id,
          title: `SSR ${id.slice(-2)}`,
          status,
          isTest,
          deliveryMode: "online" as const,
          startTime: start,
          endTime: end,
          createdByLegalEntityId: ENTITY,
        });
        await tx
          .insert(sale)
          .values([
            row(ids.laxLive, "active", at(-2 * HOUR), at(2 * HOUR)),
            row(ids.laxEnded, "ended", at(-3 * DAY), at(-2 * DAY)),
            row(ids.laxDraft, "draft", at(DAY), at(2 * DAY)),
            row(ids.atgLive, "draft", at(-2 * HOUR), at(2 * HOUR)),
            row(ids.atgUpcoming, "draft", at(DAY), at(2 * DAY)),
            row(ids.atgPrivateTest, "draft", at(-2 * HOUR), at(2 * HOUR)),
            row(ids.atgSold, "draft", at(-10 * DAY), at(-9 * DAY)),
            row(ids.atgSoldLongAgo, "draft", at(-600 * DAY), at(-599 * DAY)),
            row(ids.atgTestSale, "draft", at(-2 * HOUR), at(2 * HOUR), true),
          ]);

        const lotRow = (id: string, saleId: string, price: string, status: "ended" | "draft") => ({
          id,
          saleId,
          lotNumber: 1,
          title: `Lot ${id.slice(-2)}`,
          sellerLegalEntityId: ENTITY,
          auctionType: "english" as const,
          startingPrice: "100",
          currentPrice: price,
          status,
          ...(status === "ended" ? { winnerId: SELLER } : {}),
          startTime: at(-3 * DAY),
          endTime: at(-2 * DAY),
        });
        // A sold LAX lot; the lots behind the ATG lot links are drafts, as on a sale ATG runs.
        await tx
          .insert(lot)
          .values([
            lotRow(uuid("b", 1), ids.laxEnded, "1000.00", "ended"),
            lotRow(uuid("b", 4), ids.atgLive, "100", "draft"),
            lotRow(uuid("b", 5), ids.atgUpcoming, "100", "draft"),
            lotRow(uuid("b", 6), ids.atgPrivateTest, "100", "draft"),
            lotRow(uuid("b", 7), ids.atgSold, "100", "draft"),
            lotRow(uuid("b", 8), ids.atgSoldLongAgo, "100", "draft"),
            lotRow(uuid("b", 9), ids.atgTestSale, "100", "draft"),
          ]);
        const link = (
          saleId: string,
          remoteStatus: "published" | "closed",
          distribution: "public_marketplace" | "private_test",
          closedAt?: Date,
        ) => ({
          saleId,
          atgAuctionId: `atg-${saleId.slice(-2)}`,
          remoteStatus,
          distribution,
          closedAt: closedAt ?? null,
        });
        await tx
          .insert(atgAuctionLink)
          .values([
            link(ids.atgLive, "published", "public_marketplace"),
            link(ids.atgUpcoming, "published", "public_marketplace"),
            link(ids.atgPrivateTest, "published", "private_test"),
            link(ids.atgSold, "closed", "public_marketplace", at(-8 * DAY)),
            link(ids.atgSoldLongAgo, "closed", "public_marketplace", at(-598 * DAY)),
            link(ids.atgTestSale, "closed", "public_marketplace", at(-DAY)),
          ]);
        const atgLot = (
          lotKey: number,
          saleId: string,
          sold: boolean,
          hammerPrice: string | null,
        ) => ({
          lotId: uuid("b", lotKey),
          saleId,
          atgLotId: `atg-lot-${lotKey}`,
          sold,
          hammerPrice,
        });
        await tx
          .insert(atgLotLink)
          .values([
            atgLot(4, ids.atgLive, false, null),
            atgLot(5, ids.atgUpcoming, false, null),
            atgLot(6, ids.atgPrivateTest, false, null),
            atgLot(7, ids.atgSold, true, "2500.50"),
            atgLot(8, ids.atgSoldLongAgo, true, "9000.00"),
            atgLot(9, ids.atgTestSale, true, "700.00"),
          ]);

        const ours = new Set<string>(Object.values(ids));
        const listed = async (filter: Parameters<typeof sales.list>[0]) =>
          (await sales.list({ ...filter, q: "SSR", limit: 100, offset: 0 }))
            .map((s) => s.id)
            .filter((id) => ours.has(id))
            .sort();
        const counted = (filter: Parameters<typeof sales.countMatching>[0]) =>
          sales.countMatching({ ...filter, q: "SSR" });
        const sorted = (...list: string[]) => [...list].sort();

        const bucket = (name: "draft" | "upcoming" | "live" | "ended") => ({
          staffState: { bucket: name, now: NOW },
        });
        const cards = { excludeTestSales: true, excludeAtgPrivateTest: true };

        // The Live and Upcoming tabs hold the ATG sales as well, and the Draft tab never does.
        expect(await listed(bucket("live"))).toEqual(
          sorted(ids.laxLive, ids.atgLive, ids.atgPrivateTest),
        );
        expect(await listed(bucket("upcoming"))).toEqual(sorted(ids.atgUpcoming));
        expect(await listed(bucket("draft"))).toEqual(sorted(ids.laxDraft));
        expect(await listed(bucket("ended"))).toEqual(
          sorted(ids.laxEnded, ids.atgSold, ids.atgSoldLongAgo, ids.atgTestSale),
        );
        // The list and the count read the same filter.
        expect(await counted(bucket("live"))).toBe(3);
        expect(await counted(bucket("ended"))).toBe(4);

        // An ATG sale that has ended is closed, never settled: LAX has no winner to be paid by.
        expect(await listed({ ...bucket("ended"), settlementStatus: "unsettled" })).toEqual(
          sorted(ids.laxEnded, ids.atgSold, ids.atgSoldLongAgo, ids.atgTestSale),
        );
        expect(await listed({ ...bucket("ended"), settlementStatus: "settled" })).toEqual([]);
        // "By hand" names the ATG sales alone; "to settle" leaves them out.
        expect(await listed({ ...bucket("ended"), settlementStatus: "by_hand" })).toEqual(
          sorted(ids.atgSold, ids.atgSoldLongAgo, ids.atgTestSale),
        );
        expect(await listed({ ...bucket("ended"), settlementStatus: "to_settle" })).toEqual(
          sorted(ids.laxEnded),
        );

        // Exactly the sales named; an empty list names none.
        expect(await listed({ saleIds: [ids.atgLive, ids.laxDraft] })).toEqual(
          sorted(ids.atgLive, ids.laxDraft),
        );
        expect(await listed({ saleIds: [] })).toEqual([]);

        // The cards leave out test sales and private-test auctions; "on ATG" counts the rest.
        expect(await counted({ ...bucket("live"), ...cards })).toBe(2);
        expect(await counted({ ...bucket("live"), ...cards, atgOwned: true })).toBe(1);
        expect(await counted({ ...bucket("upcoming"), ...cards, atgOwned: true })).toBe(1);
        expect(await listed({ atgOwned: true })).toEqual(
          sorted(
            ids.atgLive,
            ids.atgUpcoming,
            ids.atgPrivateTest,
            ids.atgSold,
            ids.atgSoldLongAgo,
            ids.atgTestSale,
          ),
        );

        // Needs setup leaves out every draft ATG owns or holds.
        expect(await listed({ needsSetup: true })).toEqual(sorted(ids.laxDraft));
        expect(await counted({ ...bucket("draft"), needsSetup: true })).toBe(1);

        // Hammer of the last 12 months: test sales left out, ATG measured by its close.
        const laxHammer = (await lots.sumEndedHammer({ endedSince: SINCE, excludeTestSales: true }))
          .total;
        expect(laxHammer).toBe("1000.00");
        expect(await atgHammer.sumClosedHammer(SINCE)).toBe("2500.50");
        throw rollback;
      });
    } catch (err) {
      if (err !== rollback) throw err;
    }
  });
});
