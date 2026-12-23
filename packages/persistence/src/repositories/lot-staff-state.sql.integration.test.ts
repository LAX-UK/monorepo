import { type Database, createDb } from "@auction/db";
import { atgAuctionLink, atgLotLink, legalEntity, lot, sale, user } from "@auction/db/schema";
import { type SaleStaffStateFacts, atgLotStaffState, saleStaffState } from "@auction/domain";
import {
  ATG_NOT_SOLD_LOT_STATUS_CODE,
  type LotStatus,
  type SaleStatus,
  atgLotOutcome,
} from "@auction/types";
import { and, inArray } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { DrizzleAtgLinkReader } from "./drizzle-atg-link.reader.js";
import { lotStaffStatusCondition, lotStaffStatusSql } from "./lot-staff-state.sql.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

const NOW = new Date("2026-12-13T18:00:00Z");
const HOUR = 3_600_000;
const at = (offsetHours: number) => new Date(NOW.getTime() + offsetHours * HOUR);

const SELLER = "lot-staff-state-seller";
const ENTITY = "6b7a0000-0000-4000-8000-000000000001";

type AtgLot = { sold: boolean | null; status: string | null };
const OPEN: AtgLot = { sold: null, status: "1" };
const SOLD: AtgLot = { sold: true, status: null };
const UNSOLD: AtgLot = { sold: false, status: ATG_NOT_SOLD_LOT_STATUS_CODE };

type SaleCase = {
  name: string;
  status?: SaleStatus;
  start: Date;
  end: Date;
  link?: {
    remoteStatus: "created" | "published" | "closed";
    closedAt?: Date;
    /** Lots ATG holds, besides the lot under test. */
    others?: AtgLot[];
  };
};

const SALES: SaleCase[] = [
  { name: "LAX draft", start: at(-2), end: at(2) },
  { name: "LAX scheduled", status: "scheduled", start: at(24), end: at(48) },
  { name: "LAX active", status: "active", start: at(-2), end: at(2) },
  { name: "LAX ended", status: "ended", start: at(-48), end: at(-24) },
  { name: "LAX cancelled", status: "cancelled", start: at(-2), end: at(2) },
  { name: "ATG upcoming", start: at(24), end: at(48), link: { remoteStatus: "published" } },
  { name: "ATG live", start: at(-2), end: at(2), link: { remoteStatus: "published" } },
  { name: "ATG past its end", start: at(-48), end: at(-1), link: { remoteStatus: "published" } },
  {
    name: "ATG closed with a lot sold",
    start: at(-96),
    end: at(-72),
    link: { remoteStatus: "closed", closedAt: at(-48), others: [SOLD] },
  },
  {
    name: "ATG closed with nothing sold",
    start: at(-96),
    end: at(-72),
    link: { remoteStatus: "closed", closedAt: at(-48), others: [UNSOLD] },
  },
  {
    name: "ATG created, not published",
    start: at(-2),
    end: at(2),
    link: { remoteStatus: "created" },
  },
];

/** The lot under test in each sale: sent to ATG as open, sold or not sold, or never sent. */
const LOT_KINDS: Array<{
  name: string;
  atg: AtgLot | null;
  stored: LotStatus;
  /** The ATG link still names another sale: the lot was moved out of it. */
  movedFromLive?: boolean;
}> = [
  { name: "open on ATG", atg: OPEN, stored: "draft" },
  { name: "sold on ATG", atg: SOLD, stored: "draft" },
  { name: "not sold on ATG", atg: UNSOLD, stored: "draft" },
  { name: "never sent to ATG", atg: null, stored: "draft" },
  { name: "moved in from another ATG sale", atg: OPEN, stored: "draft", movedFromLive: true },
  { name: "stored scheduled", atg: null, stored: "scheduled" },
  { name: "stored active", atg: null, stored: "active" },
  { name: "stored ended", atg: null, stored: "ended" },
  { name: "stored cancelled", atg: null, stored: "cancelled" },
];

const LIVE_ATG_SALE = SALES.findIndex((c) => c.name === "ATG live");

const STATUSES = ["draft", "scheduled", "active", "ended"] as const;

describe.skipIf(!HAS_DB)("lotStaffStatusSql parity (integration)", () => {
  it("reads every lot's status as the domain rule does, and as exactly one status", async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL required");
    const db = createDb(databaseUrl);
    const rollback = new Error("rollback_lot_staff_state_parity");
    const seededAt = new Date("2026-10-01T00:00:00Z");
    const saleIdOf = (s: number) => `6b7a0000-0000-4000-8000-${String(s + 100).padStart(12, "0")}`;
    const lotIdOf = (s: number, k: number) =>
      `6b7b0000-0000-4000-8000-${String(s * 100 + k + 1000).padStart(12, "0")}`;
    const otherLotIdOf = (s: number, n: number) =>
      `6b7d0000-0000-4000-8000-${String(s * 100 + n + 1000).padStart(12, "0")}`;

    try {
      await db.transaction(async (tx) => {
        await tx.insert(user).values({
          id: SELLER,
          name: "Seller",
          email: "lot-staff-state@integration.test",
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

        const newLot = (id: string, saleId: string, n: number, c: SaleCase, status: LotStatus) =>
          tx.insert(lot).values({
            id,
            saleId,
            lotNumber: n,
            title: `${c.name} lot ${n}`,
            status,
            sellerLegalEntityId: ENTITY,
            auctionType: "english",
            startingPrice: "100",
            currentPrice: "100",
            startTime: c.start,
            endTime: c.end,
          });

        // The live ATG sale goes first: a moved lot's link names it.
        const seedOrder = [LIVE_ATG_SALE, ...SALES.keys()].filter(
          (s, i, all) => all.indexOf(s) === i,
        );
        for (const s of seedOrder) {
          const c = SALES[s] as SaleCase;
          const saleId = saleIdOf(s);
          await tx.insert(sale).values({
            id: saleId,
            title: c.name,
            status: c.status ?? "draft",
            startTime: c.start,
            endTime: c.end,
            createdByLegalEntityId: ENTITY,
          });
          if (c.link) {
            await tx.insert(atgAuctionLink).values({
              saleId,
              atgAuctionId: "atg-auction",
              remoteStatus: c.link.remoteStatus,
              distribution: "public_marketplace",
              closedAt: c.link.closedAt ?? null,
              publishedAt: at(-100),
              lastPolledAt: new Date(NOW.getTime() - 60_000),
            });
            for (const [n, other] of (c.link.others ?? []).entries()) {
              const id = otherLotIdOf(s, n);
              await newLot(id, saleId, 200 + n, c, "draft");
              await tx.insert(atgLotLink).values({
                lotId: id,
                saleId,
                atgLotId: `atg-other-${s}-${n}`,
                sold: other.sold,
                status: other.status,
              });
            }
          }
          for (const [k, kind] of LOT_KINDS.entries()) {
            const id = lotIdOf(s, k);
            await newLot(id, saleId, k + 1, c, kind.stored);
            // A lot sent to ATG needs the sale's ATG auction; a sale with no link has none.
            if (kind.atg && c.link) {
              // A moved lot's link still names the sale it came from (the live ATG sale).
              const linkSaleId = kind.movedFromLive ? saleIdOf(LIVE_ATG_SALE) : saleId;
              await tx.insert(atgLotLink).values({
                lotId: id,
                saleId: linkSaleId,
                atgLotId: `atg-lot-${s}-${k}`,
                sold: kind.atg.sold,
                status: kind.atg.status,
              });
            }
          }
        }

        const conn = tx as unknown as Database;
        const saleIds = SALES.map((_, s) => saleIdOf(s));
        const ownerships = await new DrizzleAtgLinkReader(conn).getSaleOwnerships(saleIds);
        const allLotIds = SALES.flatMap((_, s) => LOT_KINDS.map((__, k) => lotIdOf(s, k)));

        // Which status the SQL reads each lot as.
        const twin = lotStaffStatusSql(NOW);
        const sqlStatus = new Map<string, string[]>(allLotIds.map((id) => [id, []]));
        for (const status of STATUSES) {
          const rows = await tx
            .select({ id: lot.id })
            .from(lot)
            .where(and(inArray(lot.id, allLotIds), twin[status]));
          for (const row of rows) sqlStatus.get(row.id)?.push(status);
        }
        // The filter used by the list and the counts agrees with the twin.
        const viaFilter = await tx
          .select({ id: lot.id })
          .from(lot)
          .where(and(inArray(lot.id, allLotIds), lotStaffStatusCondition(["active"], NOW)));

        const expectedActive: string[] = [];
        for (const [s, c] of SALES.entries()) {
          const ownership = ownerships.get(saleIdOf(s));
          if (!ownership) throw new Error(`${c.name}: no ownership read`);
          const facts = {
            status: c.status ?? "draft",
            startTime: c.start,
            endTime: c.end,
            sellingPlatform: ownership.sellingPlatform,
            atgRemoteStatus: ownership.atgRemoteStatus,
            atgLinked: ownership.atgRemoteStatus !== null,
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
          const bucket = saleStaffState(facts, NOW).bucket;

          for (const [k, kind] of LOT_KINDS.entries()) {
            const id = lotIdOf(s, k);
            const label = `${c.name}, lot ${kind.name}`;
            // The rule applies to a draft lot that ATG has, in a sale ATG owns.
            const movedOut = kind.movedFromLive === true && s !== LIVE_ATG_SALE;
            const onAtg =
              kind.stored === "draft" && kind.atg !== null && c.link !== undefined && !movedOut;
            const outcome = kind.atg
              ? atgLotOutcome({ sold: kind.atg.sold, remoteStatus: kind.atg.status })
              : "open";
            const atgState =
              onAtg && ownership.sellingPlatform === "atg"
                ? atgLotStaffState(bucket, outcome)
                : null;
            const expected = atgState?.status ?? kind.stored;
            const read = (sqlStatus.get(id) ?? []).filter((x) => x !== undefined);
            const storedKnown = (STATUSES as readonly string[]).includes(expected);
            expect(read, `${label}: SQL status`).toEqual(storedKnown ? [expected] : []);
            if (expected === "active") expectedActive.push(id);
          }
        }
        expect(viaFilter.map((r) => r.id).sort(), "the list filter agrees").toEqual(
          expectedActive.sort(),
        );
        throw rollback;
      });
    } catch (err) {
      if (err !== rollback) throw err;
    }
  });
});
