import { randomUUID } from "node:crypto";
import { type Database, createDb } from "@auction/db";
import { DEPARTMENTS } from "@auction/domain";
import {
  DrizzleAdminHomeQueueAgesReader,
  DrizzleAdminHomeTodayReader,
  DrizzleAdminSaleLiveProgressReader,
  DrizzleAdminSaleReadinessReader,
  DrizzleStaffDepartmentReader,
} from "@auction/persistence/repositories";
import { homeSummarySchema, homeTodaySchema } from "@auction/validators";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { londonDaySpan } from "../home-metrics/home-metrics-window.js";
import { AdminHomeSummaryService } from "./admin-home-summary.service.js";
import { AdminHomeTodayService } from "./admin-home-today.service.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

/** Tuesday 15 July 2031, 13:00 in London (BST). Far ahead, so no real rows interfere. */
const NOW = new Date("2031-07-15T12:00:00Z");
const at = (iso: string) => new Date(iso);

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

async function inRolledBackTransaction(body: (tx: Tx) => Promise<void>): Promise<void> {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const rollback = new Error("rollback_test_tx");
  try {
    await db.transaction(async (tx) => {
      await body(tx);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
}

async function seed(tx: Tx) {
  const run = async (q: ReturnType<typeof sql>) => {
    const res = await tx.execute(q);
    return (Array.isArray(res) ? res : ((res as { rows?: unknown[] }).rows ?? [])) as Record<
      string,
      unknown
    >[];
  };
  const tag = randomUUID().slice(0, 8);
  const staff = `hs-staff-${tag}`;
  const bidders = [1, 2, 3].map((i) => `hs-bidder${i}-${tag}`);
  for (const id of [staff, ...bidders]) {
    await run(sql`INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at)
      VALUES (${id}, ${id}, ${`${id}@integration.test`}, true, now(), now())`);
  }
  await run(sql`INSERT INTO bid_user_profile (user_id, role, staff_department, created_at, updated_at)
    VALUES (${staff}, 'staff', 'watches-clocks', now(), now())`);
  const entity = async (name: string) => {
    const id = randomUUID();
    await run(sql`INSERT INTO legal_entity (id, display_name, kind, subkind, created_by_user_id, status)
      VALUES (${id}, ${`${name}-${tag}`}, 'organisation', 'gallery', ${staff}, 'approved')`);
    return id;
  };
  const seller = await entity("seller");
  const buyer = await entity("buyer");
  const [cat] =
    await run(sql`INSERT INTO category (name, slug) VALUES ('watches-clocks', 'watches-clocks')
      ON CONFLICT (slug) DO UPDATE SET name = category.name RETURNING id`);
  const watches = String(cat?.id);

  const sale = async (
    title: string,
    status: string,
    start: string,
    end: string,
    options: { isTest?: boolean; cover?: string } = {},
  ) => {
    const id = randomUUID();
    await run(sql`INSERT INTO sale (id, title, start_time, end_time, created_by_legal_entity_id, status, is_test, cover_images)
      VALUES (${id}, ${`${title}-${tag}`}, ${at(start)}, ${at(end)}, ${seller}, ${status}, ${options.isTest ?? false},
        ${options.cover ? sql`ARRAY[${options.cover}]::text[]` : sql`ARRAY[]::text[]`})`);
    await run(sql`INSERT INTO sale_categories (sale_id, category_id) VALUES (${id}, ${watches})`);
    return id;
  };
  const lot = async (
    saleId: string,
    n: number,
    status: string,
    sold: boolean,
    end: string,
    price = 1,
  ) => {
    const id = randomUUID();
    const endAt = at(end);
    await run(sql`INSERT INTO lot (id, title, auction_type, starting_price, current_price, start_time, end_time,
        seller_legal_entity_id, status, winner_id, sale_id, lot_number)
      VALUES (${id}, ${`lot-${tag}`}, 'english', 1, ${price}, ${new Date(endAt.getTime() - 86_400_000)}, ${endAt},
        ${seller}, ${status}, ${sold ? (bidders[0] as string) : null}, ${saleId}, ${n})`);
    return id;
  };

  const live = await sale("Live", "active", "2031-07-15T08:00:00Z", "2031-07-15T20:00:00Z", {
    cover: "sales/live-cover.jpg",
  });
  const upcoming = await sale(
    "Upcoming",
    "scheduled",
    "2031-07-15T15:00:00Z",
    "2031-07-16T15:00:00Z",
  );
  const testSale = await sale("Test", "active", "2031-07-15T08:00:00Z", "2031-07-15T20:00:00Z", {
    isTest: true,
  });
  const l1 = await lot(live, 1, "ended", true, "2031-07-15T10:00:00Z", 1000);
  await lot(live, 2, "ended", false, "2031-07-15T10:10:00Z", 5);
  await lot(live, 3, "active", false, "2031-07-15T13:00:00Z");
  await lot(live, 4, "active", false, "2031-07-15T13:10:00Z");
  await lot(testSale, 1, "active", false, "2031-07-15T12:30:00Z");
  await run(sql`INSERT INTO bid (lot_id, bidder_id, amount, buyer_legal_entity_id, created_at)
    VALUES (${l1}, ${bidders[0] as string}, 10, ${buyer}, ${at("2031-07-15T09:00:00Z")}),
           (${l1}, ${bidders[1] as string}, 20, ${buyer}, ${at("2031-07-15T09:10:00Z")})`);
  await run(sql`INSERT INTO sale_registration (sale_id, user_id, buyer_legal_entity_id, requested_at, status, decided_at)
    VALUES (${live}, ${bidders[0] as string}, ${buyer}, ${at("2031-07-10T10:00:00Z")}, 'approved'::sale_registration_status, ${at("2031-07-11T10:00:00Z")}),
           (${live}, ${bidders[1] as string}, ${buyer}, ${at("2031-07-10T10:00:00Z")}, 'pending'::sale_registration_status, NULL)`);
  await run(sql`INSERT INTO telephone_bid_booking (sale_id, user_id, buyer_legal_entity_id, phone_e164, status)
    VALUES (${live}, ${bidders[0] as string}, ${buyer}, '+447700900000', 'confirmed'::telephone_bid_booking_status),
           (${live}, ${bidders[1] as string}, ${buyer}, '+447700900001', 'cancelled'::telephone_bid_booking_status)`);

  const [venue] =
    await run(sql`INSERT INTO venue (legal_entity_id, name, address_line1, city, postcode, country)
    VALUES (${seller}, ${`venue-${tag}`}, '1 High Street', 'London', 'N1 1AA', 'GB') RETURNING id`);
  const booking = async (start: string, status = "booked", seat = 1) => {
    await run(sql`INSERT INTO collection_booking (legal_entity_id, venue_id, slot_start, slot_end, seat, collector_kind, collector_name, idempotency_key, request_fingerprint, status)
      VALUES (${buyer}, ${String(venue?.id)}, ${at(start)}, ${new Date(at(start).getTime() + 1_800_000)}, ${seat}, 'self', 'Collector', ${randomUUID()}, ${randomUUID()}, ${status})`);
  };
  await booking("2031-07-15T09:00:00Z");
  await booking("2031-07-15T09:00:00Z", "booked", 2);
  await booking("2031-07-15T14:00:00Z", "cancelled");
  await booking("2031-07-16T09:00:00Z");

  await run(sql`INSERT INTO telephone_bid_booking (sale_id, user_id, buyer_legal_entity_id, phone_e164, status, created_at)
    VALUES (${live}, ${bidders[2] as string}, ${buyer}, '+447700900002', 'requested'::telephone_bid_booking_status, ${at("2030-01-02T00:00:00Z")})`);
  await run(sql`INSERT INTO payout (legal_entity_id, period_start, period_end, gross_amount, platform_fee, stripe_fee, net_amount, status, created_at)
    VALUES (${seller}, ${at("2029-12-01T00:00:00Z")}, ${at("2030-01-03T00:00:00Z")}, 5, 0, 0, 5, 'failed', ${at("2030-01-03T00:00:00Z")})`);

  const dispute = async (due: string, evidence = false, closed = false) => {
    const id = randomUUID();
    await run(sql`INSERT INTO dispute_case (id, stripe_dispute_id, stripe_charge_id, amount_pence, currency, status,
        due_by, evidence_submitted, allocation_state, stripe_created_at, last_event_at, closed_at, created_at)
      VALUES (${id}, ${`dp_${id}`}, ${`ch_${id}`}, 1000, 'gbp', 'needs_response', ${at(due)}, ${evidence},
        'allocated', ${at("2031-07-01T00:00:00Z")}, ${at("2031-07-01T00:00:00Z")}, ${closed ? at("2031-07-02T00:00:00Z") : null},
        ${at("2030-01-01T00:00:00Z")})`);
    return id;
  };
  const dueToday = await dispute("2031-07-15T16:00:00Z");
  await dispute("2031-07-15T17:00:00Z", true);
  await dispute("2031-07-15T18:00:00Z", false, true);
  const pastDue = await dispute("2031-07-14T10:00:00Z");

  return { run, tag, staff, live, upcoming, testSale, dueToday, pastDue, seller };
}

describe.skipIf(!HAS_DB)("home summary and today (integration)", () => {
  it("reads today's events from a real database: no test sales, no cancelled bookings, only open disputes", async () => {
    await inRolledBackTransaction(async (tx) => {
      const f = await seed(tx);
      const reader = new DrizzleAdminHomeTodayReader(
        tx as unknown as Database,
        DEPARTMENTS.map((d) => d.slug),
      );
      const labels = new Map(DEPARTMENTS.map((d) => [d.slug, d.label]));
      const service = new AdminHomeTodayService({
        reader,
        departmentName: (slug) => (slug ? (labels.get(slug) ?? null) : null),
        dataRequestsDue: async () => [],
        now: () => NOW,
      });
      const today = homeTodaySchema.parse(
        await service.getToday({ role: "staff", staffRoles: ["administrator"] }),
      );
      expect(today.date).toBe("2031-07-15");
      const ids = today.events.map((e) => e.id);
      expect(ids).toContain(`sale-opens:${f.live}`);
      expect(ids).toContain(`sale-opens:${f.upcoming}`);
      expect(ids).toContain(`sale-closes:${f.live}`);
      expect(ids).toContain(`first-lot-closes:${f.live}`);
      expect(ids).toContain(`telephone:${f.live}`);
      expect(ids).toContain(`dispute-due:${f.dueToday}`);
      // The 16th's sale close, the test sale and the already-answered or closed disputes are out.
      expect(ids).not.toContain(`sale-closes:${f.upcoming}`);
      expect(ids.some((id) => id.includes(f.testSale))).toBe(false);
      expect(ids.filter((id) => id.startsWith("dispute-due:") && id.endsWith(f.pastDue))).toEqual(
        [],
      );
      const live = today.events.find((e) => e.id === `sale-opens:${f.live}`);
      expect(live).toMatchObject({ kind: "sale", live: true, detail: "Watches & clocks" });
      const phones = today.events.find((e) => e.id === `telephone:${f.live}`);
      expect(phones?.title).toBe("2 telephone lines booked");
      const collections = today.events.filter((e) => e.type === "collections");
      expect(collections.map((e) => e.title)).toContain("2 collections");
      const times = today.events.map((e) => Date.parse(e.at));
      expect(times).toEqual([...times].sort((a, b) => a - b));

      // A clerk sees the sale and the phones but neither the dispute (finance) nor, here, nothing else.
      const clerk = await service.getToday({ role: "staff", staffRoles: ["saleroom_clerk"] });
      expect(clerk.events.some((e) => e.type === "dispute_due")).toBe(false);
      expect(clerk.events.some((e) => e.type === "telephone_bidding")).toBe(true);
    });
  });

  it("counts how long queues have waited, and how many disputes are past their reply-by", async () => {
    await inRolledBackTransaction(async (tx) => {
      const f = await seed(tx);
      const ages = await new DrizzleAdminHomeQueueAgesReader(
        tx as unknown as Database,
      ).readQueueAges(NOW);
      expect(Object.keys(ages).sort()).toEqual([
        "condition_reports",
        "disputes",
        "failed_payouts",
        "manual_review",
        "submissions",
        "telephone_bookings",
      ]);
      expect(ages.disputes?.pastDeadline).toBeGreaterThanOrEqual(1);
      expect(ages.disputes?.dueAt).toBeInstanceOf(Date);
      // Other committed rows may be older, never newer than the ones seeded here.
      expect(ages.telephone_bookings?.oldestAt?.getTime()).toBeLessThanOrEqual(
        at("2030-01-02T00:00:00Z").getTime(),
      );
      expect(ages.failed_payouts?.oldestAt?.getTime()).toBeLessThanOrEqual(
        at("2030-01-03T00:00:00Z").getTime(),
      );
      expect(ages.disputes?.oldestAt?.getTime()).toBeLessThanOrEqual(
        at("2030-01-01T00:00:00Z").getTime(),
      );
      // The reply-by of the dispute already answered, and of the closed one, is not counted.
      const past = ages.disputes?.pastDeadline ?? 0;
      expect(past).toBeGreaterThanOrEqual(1);
      expect(f.pastDue).toBeTruthy();
    });
  });

  it("reads live progress for many sales in one go, and a cover and department for the readiness rows", async () => {
    await inRolledBackTransaction(async (tx) => {
      // This case reads every upcoming and live sale, then counts them in a second query. Other test
      // files commit sales to the same database in parallel, so under read committed the two reads can
      // differ. One snapshot for the whole transaction keeps them comparable. It has to be set before
      // the first query, and the sales seeded below stay visible to their own transaction.
      await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ`);
      const f = await seed(tx);
      const db = tx as unknown as Database;
      const progress = await new DrizzleAdminSaleLiveProgressReader(db).readProgress([
        f.live,
        f.upcoming,
      ]);
      expect(progress.get(f.live)).toMatchObject({
        lotsTotal: 4,
        lotsClosed: 2,
        lotsSold: 1,
        hammerPence: 100_000,
        nextLotNumber: 3,
        bids: 2,
        bidders: 1,
      });
      expect(progress.get(f.live)?.nextLotClosesAt?.toISOString()).toBe("2031-07-15T13:00:00.000Z");
      expect(progress.get(f.upcoming)).toMatchObject({ lotsTotal: 0, bids: 0, bidders: 0 });

      const readiness = new DrizzleAdminSaleReadinessReader(
        db,
        () => NOW,
        DEPARTMENTS.map((d) => d.slug),
      );
      const rows = await readiness.listUpcomingAndLiveSales(500);
      const row = rows.find((r) => r.saleId === f.live);
      expect(row).toMatchObject({
        department: "watches-clocks",
        coverKey: "sales/live-cover.jpg",
        staffBucket: "live",
      });
      expect(row?.endTime?.toISOString()).toBe("2031-07-15T20:00:00.000Z");
      expect(rows.find((r) => r.saleId === f.upcoming)?.coverKey).toBeNull();

      // The department is filtered in the database, and counted over every sale, not the rows read.
      const watches = await readiness.listUpcomingAndLiveSales(500, "watches-clocks");
      expect(watches.every((r) => r.department === "watches-clocks")).toBe(true);
      expect(watches.map((r) => r.saleId)).toContain(f.live);
      expect(await readiness.listUpcomingAndLiveSales(500, "fine-prints")).toEqual([]);
      const one = await readiness.listUpcomingAndLiveSales(1, "watches-clocks");
      expect(one).toHaveLength(1);
      const counted = await readiness.countListedSales();
      const counts = counted.departments;
      expect(counts.find((c) => c.department === "watches-clocks")?.count).toBe(watches.length);
      expect(counts.reduce((sum, c) => sum + c.count, 0)).toBe(rows.length);
      expect(counted.live).toBe(rows.filter((r) => r.staffBucket === "live").length);
    });
  });

  it("reads the department on a staff record, and null where none is set", async () => {
    await inRolledBackTransaction(async (tx) => {
      const f = await seed(tx);
      const reader = new DrizzleStaffDepartmentReader(tx as unknown as Database);
      expect(await reader.getDepartment(f.staff)).toBe("watches-clocks");
      expect(await reader.getDepartment(`nobody-${f.tag}`)).toBeNull();
    });
  });

  it("answers the summary for a role with no queues without failing", async () => {
    await inRolledBackTransaction(async (tx) => {
      const f = await seed(tx);
      const db = tx as unknown as Database;
      const service = new AdminHomeSummaryService({
        counters: {
          navCounts: async () => ({ saleroomLiveCount: 1 }) as never,
          dataRequests: async () => ({ dueSoon: 0, overdue: 0 }),
          deliveriesWaiting: async () => 0,
          purchaseProblemsOpen: async () => 0,
          inbox: async () => ({ waiting: 0, overdue: 0 }),
          enquiries: async () => ({ waiting: 0, late: 0 }),
          privateSales: async () => ({ total: 0, urgent: 0 }),
        },
        ages: new DrizzleAdminHomeQueueAgesReader(db),
        workItems: {
          assignedTo: async () => ({ total: 0, overdue: 0, items: [] }),
        },
        departments: new DrizzleStaffDepartmentReader(db),
        now: () => NOW,
      });
      const summary = homeSummarySchema.parse(
        await service.getSummary({ userId: f.staff, role: "staff", staffRoles: ["read_only"] }),
      );
      expect(summary.viewer).toEqual({ viewOnly: true, department: "watches-clocks" });
      expect(summary.assigned).toBeNull();
      expect(londonDaySpan(NOW).key).toBe("2031-07-15");
    });
  });
});
