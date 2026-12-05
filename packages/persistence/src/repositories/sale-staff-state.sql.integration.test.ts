import { type Database, createDb } from "@auction/db";
import { atgAuctionLink, atgLotLink, legalEntity, lot, sale, user } from "@auction/db/schema";
import {
  STAFF_SALE_BUCKETS,
  type SaleSetupFacts,
  type SaleStaffStateFacts,
  type StaffSaleBucket,
  saleNeedsSetup,
  saleStaffState,
} from "@auction/domain";
import { ATG_SOLD_LOT_STATUS_CODE, type SaleStatus } from "@auction/types";
import { and, inArray } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { DrizzleAtgLinkReader } from "./drizzle-atg-link.reader.js";
import { saleNeedsSetupSql, saleStaffStateSql } from "./sale-staff-state.sql.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

const NOW = new Date("2026-12-13T18:00:00Z");
const HOUR = 3_600_000;
const at = (offsetHours: number) => new Date(NOW.getTime() + offsetHours * HOUR);

const SELLER = "staff-state-parity-seller";
const ENTITY = "5a7a0000-0000-4000-8000-000000000001";

type AtgLot = { sold: boolean | null; status: string | null };

/** One sale, as seeded: the row, its ATG link, its ATG lots and how many LAX lots it has. */
type Case = {
  name: string;
  status?: SaleStatus;
  start?: Date;
  end?: Date;
  isTest?: boolean;
  deliveryMode?: "online" | "onsite";
  locationName?: string;
  /** LAX lots, which decide "needs setup"; defaults to one. */
  laxLots?: number;
  link?: {
    remoteStatus: "pending" | "created" | "approved" | "published" | "closed";
    /** Null while ATG has not created the auction. */
    atgAuctionId: string | null;
    distribution?: "private_test" | "public_marketplace";
    closedAt?: Date;
    lots?: AtgLot[];
  };
  expectBucket: StaffSaleBucket;
  expectNeedsSetup: boolean;
};

const SOLD: AtgLot = { sold: true, status: null };
const OPEN: AtgLot = { sold: null, status: "1" };
const UNSOLD: AtgLot = { sold: false, status: "2" };
const published = (
  lots: AtgLot[] = [OPEN],
  distribution: "private_test" | "public_marketplace" = "public_marketplace",
) => ({
  remoteStatus: "published" as const,
  atgAuctionId: "atg-auction",
  distribution,
  lots,
});

const CASES: Case[] = [
  // Sales LAX runs: the stored status decides.
  { name: "LAX draft with a lot", expectBucket: "draft", expectNeedsSetup: false },
  { name: "LAX draft with no lots", laxLots: 0, expectBucket: "draft", expectNeedsSetup: true },
  {
    name: "LAX onsite draft with no venue",
    deliveryMode: "onsite",
    expectBucket: "draft",
    expectNeedsSetup: true,
  },
  {
    name: "LAX onsite draft with a venue name",
    deliveryMode: "onsite",
    locationName: "The Gallery",
    expectBucket: "draft",
    expectNeedsSetup: false,
  },
  {
    name: "LAX scheduled",
    status: "scheduled",
    start: at(24),
    end: at(48),
    expectBucket: "upcoming",
    expectNeedsSetup: false,
  },
  {
    name: "LAX scheduled that starts now",
    status: "scheduled",
    start: NOW,
    end: at(2),
    expectBucket: "upcoming",
    expectNeedsSetup: false,
  },
  {
    name: "LAX active",
    status: "active",
    start: at(-2),
    end: at(2),
    expectBucket: "live",
    expectNeedsSetup: false,
  },
  {
    name: "LAX ended",
    status: "ended",
    start: at(-48),
    end: at(-24),
    expectBucket: "ended",
    expectNeedsSetup: false,
  },
  {
    name: "LAX cancelled",
    status: "cancelled",
    expectBucket: "cancelled",
    expectNeedsSetup: false,
  },
  // Sales ATG owns: the ATG auction decides.
  {
    name: "ATG published, before its start",
    start: at(24),
    end: at(48),
    link: published(),
    expectBucket: "upcoming",
    expectNeedsSetup: false,
  },
  {
    name: "ATG published, starting this instant",
    start: NOW,
    end: at(2),
    link: published(),
    expectBucket: "live",
    expectNeedsSetup: false,
  },
  {
    name: "ATG published, open",
    start: at(-2),
    end: at(2),
    link: published(),
    expectBucket: "live",
    expectNeedsSetup: false,
  },
  {
    name: "ATG published, past its end time with lots open",
    start: at(-48),
    end: at(-1),
    link: published(),
    expectBucket: "live",
    expectNeedsSetup: false,
  },
  {
    name: "ATG published, every lot ended",
    start: at(-48),
    end: at(-1),
    link: published([SOLD, UNSOLD]),
    expectBucket: "live",
    expectNeedsSetup: false,
  },
  {
    name: "ATG published with no lots, past its end time",
    start: at(-48),
    end: at(-1),
    laxLots: 0,
    link: published([]),
    expectBucket: "live",
    expectNeedsSetup: false,
  },
  {
    name: "ATG published as a private test",
    start: at(-2),
    end: at(2),
    link: published([OPEN], "private_test"),
    expectBucket: "live",
    expectNeedsSetup: false,
  },
  {
    name: "ATG published test sale",
    isTest: true,
    start: at(-2),
    end: at(2),
    link: published(),
    expectBucket: "live",
    expectNeedsSetup: false,
  },
  {
    name: "ATG closed with a lot sold",
    start: at(-96),
    end: at(-72),
    link: {
      remoteStatus: "closed",
      atgAuctionId: "atg-auction",
      distribution: "public_marketplace",
      closedAt: at(-48),
      lots: [SOLD, UNSOLD],
    },
    expectBucket: "ended",
    expectNeedsSetup: false,
  },
  {
    name: "ATG closed with a lot sold by status code only",
    start: at(-96),
    end: at(-72),
    link: {
      remoteStatus: "closed",
      atgAuctionId: "atg-auction",
      closedAt: at(-48),
      lots: [{ sold: null, status: ATG_SOLD_LOT_STATUS_CODE }],
    },
    expectBucket: "ended",
    expectNeedsSetup: false,
  },
  {
    name: "ATG closed with a lot sold, then given a later start",
    laxLots: 0,
    start: at(24),
    end: at(48),
    link: {
      remoteStatus: "closed",
      atgAuctionId: "atg-auction",
      closedAt: at(-48),
      lots: [SOLD],
    },
    expectBucket: "ended",
    expectNeedsSetup: false,
  },
  // Sales linked to ATG that it does not own: still drafts.
  {
    name: "ATG closed with nothing sold",
    laxLots: 0,
    start: at(-96),
    end: at(-72),
    link: {
      remoteStatus: "closed",
      atgAuctionId: "atg-auction",
      closedAt: at(-48),
      lots: [UNSOLD],
    },
    expectBucket: "draft",
    expectNeedsSetup: false,
  },
  {
    name: "ATG closed with nothing sold, given a start after the close",
    laxLots: 0,
    start: at(24),
    end: at(48),
    link: {
      remoteStatus: "closed",
      atgAuctionId: "atg-auction",
      closedAt: at(-48),
      lots: [],
    },
    expectBucket: "draft",
    expectNeedsSetup: true,
  },
  {
    name: "ATG closed with nothing sold, start exactly at the close",
    laxLots: 0,
    start: at(-48),
    end: at(-24),
    link: {
      remoteStatus: "closed",
      atgAuctionId: "atg-auction",
      closedAt: at(-48),
      lots: [],
    },
    expectBucket: "draft",
    expectNeedsSetup: false,
  },
  {
    name: "not sent to ATG yet",
    laxLots: 0,
    link: { remoteStatus: "pending", atgAuctionId: null },
    expectBucket: "draft",
    expectNeedsSetup: false,
  },
  {
    name: "created on ATG, waiting for approval",
    laxLots: 0,
    link: { remoteStatus: "created", atgAuctionId: "atg-auction", lots: [OPEN] },
    expectBucket: "draft",
    expectNeedsSetup: false,
  },
  {
    name: "cancelled sale with a published ATG link",
    status: "cancelled",
    start: at(-2),
    end: at(2),
    link: published(),
    expectBucket: "cancelled",
    expectNeedsSetup: false,
  },
  {
    name: "ATG remote status stored as approved",
    laxLots: 0,
    link: { remoteStatus: "approved", atgAuctionId: "atg-auction" },
    expectBucket: "draft",
    expectNeedsSetup: false,
  },
  {
    name: "published on ATG but never created there",
    laxLots: 0,
    start: at(-2),
    end: at(2),
    link: { remoteStatus: "published", atgAuctionId: null },
    expectBucket: "draft",
    expectNeedsSetup: false,
  },
];

/** What changes how a sale looks, never which bucket it counts in. */
const DISPLAY_VARIANTS: Array<Partial<SaleStaffStateFacts>> = [
  { atgSyncEnabled: false },
  {
    atgLastPolledAt: new Date(NOW.getTime() - 3 * HOUR),
    atgPublishedAt: new Date(NOW.getTime() - 5 * HOUR),
  },
  { atgRemotePublished: false },
  { atgRemoteMissingAt: new Date(NOW.getTime() - HOUR) },
];

describe.skipIf(!HAS_DB)("saleStaffStateSql and saleNeedsSetupSql parity (integration)", () => {
  it("buckets and counts sales as the domain rule does", async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL required");
    const db = createDb(databaseUrl);
    const rollback = new Error("rollback_staff_state_parity");
    const seededAt = new Date("2026-10-01T00:00:00Z");
    const idOf = (index: number) =>
      `5a7a0000-0000-4000-8000-${String(index + 100).padStart(12, "0")}`;
    const lotIdOf = (index: number, n: number) =>
      `5a7b0000-0000-4000-8000-${String(index * 10 + n + 1000).padStart(12, "0")}`;
    // The LAX lot behind each ATG lot link, and the ATG lot ids, in ranges of their own.
    const atgBackingLotIdOf = (index: number, n: number) =>
      `5a7d0000-0000-4000-8000-${String(index * 10 + n + 1000).padStart(12, "0")}`;
    const atgLotIdOf = (index: number, n: number) => `atg-lot-${index}-${n}`;

    try {
      await db.transaction(async (tx) => {
        await tx.insert(user).values({
          id: SELLER,
          name: "Seller",
          email: "staff-state-parity@integration.test",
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

        for (const [index, c] of CASES.entries()) {
          const saleId = idOf(index);
          await tx.insert(sale).values({
            id: saleId,
            title: c.name,
            status: c.status ?? "draft",
            isTest: c.isTest ?? false,
            deliveryMode: c.deliveryMode ?? "online",
            locationName: c.locationName ?? null,
            startTime: c.start ?? at(-2),
            endTime: c.end ?? at(2),
            createdByLegalEntityId: ENTITY,
          });
          for (let n = 0; n < (c.laxLots ?? 1); n++) {
            await tx.insert(lot).values({
              id: lotIdOf(index, n),
              saleId,
              lotNumber: n + 1,
              title: `${c.name} lot ${n + 1}`,
              sellerLegalEntityId: ENTITY,
              auctionType: "english",
              startingPrice: "100",
              currentPrice: "100",
              startTime: c.start ?? at(-2),
              endTime: c.end ?? at(2),
            });
          }
          if (c.link) {
            await tx.insert(atgAuctionLink).values({
              saleId,
              atgAuctionId: c.link.atgAuctionId,
              remoteStatus: c.link.remoteStatus,
              distribution: c.link.distribution ?? "public_marketplace",
              closedAt: c.link.closedAt ?? null,
              publishedAt: at(-100),
              lastPolledAt: new Date(NOW.getTime() - 60_000),
            });
            for (const [n, atgLot] of (c.link.lots ?? []).entries()) {
              // An ATG lot hangs off a LAX lot; give each its own so the link table is satisfied.
              const lotId = atgBackingLotIdOf(index, n);
              await tx.insert(lot).values({
                id: lotId,
                saleId,
                lotNumber: 100 + n,
                title: `${c.name} ATG lot ${n + 1}`,
                sellerLegalEntityId: ENTITY,
                auctionType: "english",
                startingPrice: "100",
                currentPrice: "100",
                startTime: c.start ?? at(-2),
                endTime: c.end ?? at(2),
              });
              await tx.insert(atgLotLink).values({
                lotId,
                saleId,
                atgLotId: atgLotIdOf(index, n),
                sold: atgLot.sold,
                status: atgLot.status,
              });
            }
          }
        }

        const conn = tx as unknown as Database;
        const ids = CASES.map((_, index) => idOf(index));
        const ownerships = await new DrizzleAtgLinkReader(conn).getSaleOwnerships(ids);

        // Which buckets and which "needs setup" the SQL puts each seeded sale in.
        const sqlBuckets = new Map<string, StaffSaleBucket[]>(ids.map((id) => [id, []]));
        const predicates = saleStaffStateSql(NOW);
        for (const bucket of STAFF_SALE_BUCKETS) {
          const rows = await tx
            .select({ id: sale.id })
            .from(sale)
            .where(and(inArray(sale.id, ids), predicates[bucket]));
          for (const row of rows) sqlBuckets.get(row.id)?.push(bucket);
        }
        const needsSetupIds = new Set(
          (
            await tx
              .select({ id: sale.id })
              .from(sale)
              .where(and(inArray(sale.id, ids), saleNeedsSetupSql()))
          ).map((row) => row.id),
        );

        for (const [index, c] of CASES.entries()) {
          const saleId = idOf(index);
          const ownership = ownerships.get(saleId);
          if (!ownership) throw new Error(`${c.name}: no ownership read`);
          const start = c.start ?? at(-2);
          const end = c.end ?? at(2);
          // "Linked" for the staff rule means a link row exists, not that ATG has an auction id.
          // The read model derives it from the ownership read's remote status (null without a
          // row), so this assertion keeps that definition and the seeded rows in step.
          const atgLinked = ownership.atgRemoteStatus !== null;
          expect(atgLinked, `${c.name}: linked means a link row exists`).toBe(c.link !== undefined);
          const facts: SaleStaffStateFacts = {
            status: c.status ?? "draft",
            startTime: start,
            endTime: end,
            sellingPlatform: ownership.sellingPlatform,
            atgRemoteStatus: ownership.atgRemoteStatus,
            atgLinked,
            atgLotCount: ownership.atgLotCount,
            atgEndedLotCount: ownership.atgEndedLotCount,
            atgSoldLotCount: ownership.atgSoldLotCount,
            atgBiddingClosed:
              ownership.atgLotCount > 0 && ownership.atgEndedLotCount >= ownership.atgLotCount,
            atgPublishedAt: at(-100),
            atgLastPolledAt: new Date(NOW.getTime() - 60_000),
            atgClosedAt: c.link?.closedAt ?? null,
            atgSyncEnabled: true,
          } as SaleStaffStateFacts;

          // The SQL puts the sale in exactly one bucket, and it is the one the rule gives.
          expect(sqlBuckets.get(saleId), `${c.name}: SQL buckets`).toEqual([c.expectBucket]);
          expect(saleStaffState(facts, NOW).bucket, `${c.name}: domain bucket`).toBe(
            c.expectBucket,
          );
          // Stale, late, sync-off and changed-on-ATG sales stay in their bucket.
          for (const variant of DISPLAY_VARIANTS) {
            expect(
              saleStaffState({ ...facts, ...variant } as SaleStaffStateFacts, NOW).bucket,
              `${c.name}: domain bucket with ${JSON.stringify(variant)}`,
            ).toBe(c.expectBucket);
          }

          const setupFacts: SaleSetupFacts = {
            status: facts.status,
            startTime: start,
            endTime: end,
            deliveryMode: c.deliveryMode ?? "online",
            hasVenue: Boolean(c.locationName),
            // The lots behind the ATG lot links are lots of the sale too.
            lotCount: (c.laxLots ?? 1) + (c.link?.lots?.length ?? 0),
            sellingPlatform: ownership.sellingPlatform,
            atgLinked,
            atgRemoteStatus: ownership.atgRemoteStatus,
            atgClosedAt: c.link?.closedAt ?? null,
          };
          expect(needsSetupIds.has(saleId), `${c.name}: SQL needs setup`).toBe(c.expectNeedsSetup);
          expect(saleNeedsSetup(setupFacts), `${c.name}: domain needs setup`).toBe(
            c.expectNeedsSetup,
          );
        }
        throw rollback;
      });
    } catch (err) {
      if (err !== rollback) throw err;
    }
  });
});
