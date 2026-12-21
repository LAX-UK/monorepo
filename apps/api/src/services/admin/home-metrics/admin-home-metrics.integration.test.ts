import { randomUUID } from "node:crypto";
import { type Database, createDb } from "@auction/db";
import { DEPARTMENTS } from "@auction/domain";
import { DrizzleAdminHomeMetricsReader } from "@auction/persistence/repositories";
import type { StaffRoles } from "@auction/types";
import {
  type HomeMetricsDto,
  type HomeMetricsPeriod,
  homeMetricsSchema,
} from "@auction/validators";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { AdminHomeMetricsService } from "./admin-home-metrics.service.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

/** Tuesday 15 July 2031, 13:00 in London (BST). Far enough ahead that no real rows interfere. */
const NOW = new Date("2031-07-15T12:00:00Z");

const at = (iso: string) => new Date(iso);

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

type Fixture = { tx: Tx };

/**
 * Seeds one London summer of auction life and answers every question the home asks of it. All
 * rows are written in a transaction that is rolled back.
 */
async function seed({ tx }: Fixture) {
  const run = async (q: ReturnType<typeof sql>) => {
    const res = await tx.execute(q);
    return (Array.isArray(res) ? res : ((res as { rows?: unknown[] }).rows ?? [])) as Record<
      string,
      unknown
    >[];
  };
  const tag = randomUUID().slice(0, 8);
  const staff = `hm-staff-${tag}`;
  const bidders = [1, 2, 3].map((i) => `hm-bidder${i}-${tag}`);
  for (const id of [staff, ...bidders]) {
    await run(sql`INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at)
      VALUES (${id}, ${id}, ${`${id}@integration.test`}, true, now(), now())`);
  }
  const entity = async (name: string) => {
    const id = randomUUID();
    await run(sql`INSERT INTO legal_entity (id, display_name, kind, subkind, created_by_user_id, status)
      VALUES (${id}, ${`${name}-${tag}`}, 'organisation', 'gallery', ${staff}, 'approved')`);
    return id;
  };
  const seller = await entity("seller");
  const buyer = await entity("buyer");
  const payoutSellers = [
    await entity("p1"),
    await entity("p2"),
    await entity("p3"),
    await entity("p4"),
  ];

  const category = async (slug: string) => {
    const [row] = await run(sql`INSERT INTO category (name, slug) VALUES (${slug}, ${slug})
      ON CONFLICT (slug) DO UPDATE SET name = category.name RETURNING id`);
    return String(row?.id);
  };
  const paintings = await category("paintings");
  const watches = await category("watches-clocks");

  const sale = async (
    title: string,
    status: "ended" | "active",
    start: string,
    end: string,
    cat: string | null,
    isTest = false,
    deleted = false,
  ) => {
    const id = randomUUID();
    await run(sql`INSERT INTO sale (id, title, start_time, end_time, created_by_legal_entity_id, status, is_test, deleted_at)
      VALUES (${id}, ${`${title}-${tag}`}, ${at(start)}, ${at(end)}, ${seller}, ${status}, ${isTest}, ${deleted ? at("2031-07-14T00:00:00Z") : null})`);
    if (cat)
      await run(sql`INSERT INTO sale_categories (sale_id, category_id) VALUES (${id}, ${cat})`);
    return id;
  };

  const lot = async (input: {
    saleId: string | null;
    status: "ended" | "active";
    sold: boolean;
    hammer: number;
    end: string;
    cat?: string | null;
    deleted?: boolean;
  }) => {
    const id = randomUUID();
    const end = at(input.end);
    await run(sql`INSERT INTO lot (id, title, auction_type, starting_price, current_price, start_time, end_time,
        seller_legal_entity_id, status, winner_id, sale_id, deleted_at)
      VALUES (${id}, ${`lot-${tag}`}, 'english', 1, ${input.hammer}, ${new Date(end.getTime() - 86_400_000)}, ${end},
        ${seller}, ${input.status}, ${input.sold ? (bidders[0] as string) : null}, ${input.saleId},
        ${input.deleted ? at("2031-07-14T00:00:00Z") : null})`);
    if (input.cat)
      await run(sql`INSERT INTO lot_categories (lot_id, category_id) VALUES (${id}, ${input.cat})`);
    return id;
  };
  const bid = async (lotId: string, bidderIdx: number, created: string, amount = 10) => {
    await run(sql`INSERT INTO bid (lot_id, bidder_id, amount, buyer_legal_entity_id, created_at)
      VALUES (${lotId}, ${bidders[bidderIdx] as string}, ${amount}, ${buyer}, ${at(created)})`);
  };

  // Sales. London day of each close: A 13 Jul, B 10 Jul, C 12 Jul, E 10 Jun (the period before).
  const saleA = await sale(
    "Sale A",
    "ended",
    "2031-07-12T09:00:00Z",
    "2031-07-13T17:00:00Z",
    paintings,
  );
  const saleB = await sale(
    "Sale B",
    "ended",
    "2031-07-09T09:00:00Z",
    "2031-07-10T17:00:00Z",
    paintings,
  );
  const saleC = await sale(
    "Sale C",
    "ended",
    "2031-07-11T09:00:00Z",
    "2031-07-12T17:00:00Z",
    watches,
  );
  const saleE = await sale(
    "Sale E",
    "ended",
    "2031-06-09T09:00:00Z",
    "2031-06-10T17:00:00Z",
    paintings,
  );
  const saleTest = await sale(
    "Sale test",
    "ended",
    "2031-07-12T09:00:00Z",
    "2031-07-13T17:00:00Z",
    paintings,
    true,
  );
  const saleDeleted = await sale(
    "Sale deleted",
    "active",
    "2031-07-14T09:00:00Z",
    "2031-07-15T21:00:00Z",
    paintings,
    false,
    true,
  );
  const saleLive = await sale(
    "Sale live",
    "active",
    "2031-07-14T09:00:00Z",
    "2031-07-15T21:00:00Z",
    paintings,
  );

  const a1 = await lot({
    saleId: saleA,
    status: "ended",
    sold: true,
    hammer: 1000,
    end: "2031-07-13T16:00:00Z",
    cat: paintings,
  });
  const a2 = await lot({
    saleId: saleA,
    status: "ended",
    sold: true,
    hammer: 2000,
    end: "2031-07-13T16:10:00Z",
    cat: paintings,
  });
  const a3 = await lot({
    saleId: saleA,
    status: "ended",
    sold: true,
    hammer: 3000,
    end: "2031-07-13T16:20:00Z",
    cat: paintings,
  });
  await lot({
    saleId: saleA,
    status: "ended",
    sold: false,
    hammer: 100,
    end: "2031-07-13T16:30:00Z",
    cat: paintings,
  });
  const b1 = await lot({
    saleId: saleB,
    status: "ended",
    sold: true,
    hammer: 500,
    end: "2031-07-10T16:00:00Z",
    cat: paintings,
  });
  await lot({
    saleId: saleB,
    status: "ended",
    sold: false,
    hammer: 50,
    end: "2031-07-10T16:10:00Z",
    cat: paintings,
  });
  await lot({
    saleId: saleC,
    status: "ended",
    sold: true,
    hammer: 400,
    end: "2031-07-12T16:00:00Z",
    cat: watches,
  });
  await lot({
    saleId: saleC,
    status: "ended",
    sold: true,
    hammer: 600,
    end: "2031-07-12T16:10:00Z",
    cat: watches,
  });
  const e1 = await lot({
    saleId: saleE,
    status: "ended",
    sold: true,
    hammer: 700,
    end: "2031-06-10T16:00:00Z",
    cat: paintings,
  });
  await lot({
    saleId: saleE,
    status: "ended",
    sold: false,
    hammer: 70,
    end: "2031-06-10T16:10:00Z",
    cat: paintings,
  });
  // Left out: a test sale's lot, a deleted lot, and a lot with no sale.
  await lot({
    saleId: saleTest,
    status: "ended",
    sold: true,
    hammer: 9999,
    end: "2031-07-13T16:00:00Z",
    cat: paintings,
  });
  await lot({
    saleId: saleA,
    status: "ended",
    sold: true,
    hammer: 8888,
    end: "2031-07-13T16:40:00Z",
    cat: paintings,
    deleted: true,
  });

  // Tonight: three lots close this evening (18:45, 19:05 and 19:10 UTC; 19:45 and 20:05 in London).
  const l1 = await lot({
    saleId: saleLive,
    status: "active",
    sold: false,
    hammer: 10,
    end: "2031-07-15T18:45:00Z",
    cat: paintings,
  });
  const l2 = await lot({
    saleId: saleLive,
    status: "active",
    sold: false,
    hammer: 10,
    end: "2031-07-15T19:05:00Z",
    cat: paintings,
  });
  await lot({
    saleId: saleLive,
    status: "active",
    sold: false,
    hammer: 10,
    end: "2031-07-15T19:10:00Z",
    cat: paintings,
  });

  // Left out of tonight: lots of a test sale and of a deleted sale, closing this evening.
  const testTonight = await lot({
    saleId: saleTest,
    status: "active",
    sold: false,
    hammer: 10,
    end: "2031-07-15T19:20:00Z",
    cat: paintings,
  });
  const deletedTonight = await lot({
    saleId: saleDeleted,
    status: "active",
    sold: false,
    hammer: 10,
    end: "2031-07-15T19:25:00Z",
    cat: paintings,
  });

  // Bids: sale A's lots have 3, 2 and 1; tonight 3 bids from 2 bidders; one yesterday morning.
  await bid(a1, 0, "2031-07-13T15:00:00Z");
  await bid(a1, 1, "2031-07-13T15:05:00Z");
  await bid(a1, 2, "2031-07-13T15:10:00Z");
  await bid(a2, 0, "2031-07-13T15:20:00Z");
  await bid(a2, 1, "2031-07-13T15:25:00Z");
  await bid(a3, 0, "2031-07-13T15:30:00Z");
  await bid(l1, 0, "2031-07-15T09:00:00Z");
  await bid(l2, 1, "2031-07-15T10:30:00Z");
  await bid(l2, 0, "2031-07-15T11:00:00Z");
  await bid(l2, 2, "2031-07-14T08:00:00Z", 5);
  // Left out: bids today on lots of a test sale and of a deleted sale (a third bidder, so a leak
  // would show as an extra bidder as well as extra bids).
  await bid(testTonight, 2, "2031-07-15T09:30:00Z");
  await bid(deletedTonight, 2, "2031-07-15T09:40:00Z");

  // Registrations: sale A 3 on 11 Jul and 1 this morning, sale B 1 on 8 Jul.
  const reg = async (saleId: string, idx: number, when: string, decided: string | null = null) => {
    await run(sql`INSERT INTO sale_registration (sale_id, user_id, buyer_legal_entity_id, requested_at, status, decided_at)
      VALUES (${saleId}, ${bidders[idx] as string}, ${buyer}, ${at(when)}, ${decided ? "approved" : "pending"}::sale_registration_status, ${decided ? at(decided) : null})`);
  };
  await reg(saleA, 0, "2031-07-11T10:00:00Z", "2031-07-12T10:00:00Z");
  await reg(saleA, 1, "2031-07-11T11:00:00Z", "2031-07-12T11:00:00Z");
  await reg(saleA, 2, "2031-07-11T12:00:00Z");
  await reg(saleLive, 0, "2031-07-15T09:00:00Z", "2031-07-15T09:30:00Z");
  await reg(saleB, 0, "2031-07-08T10:00:00Z", "2031-07-09T10:00:00Z");
  // The period before: one approval, by the third bidder.
  await reg(saleE, 2, "2031-06-09T10:00:00Z", "2031-06-10T10:00:00Z");
  // Left out: today's registrations, approved, for a test sale and a deleted sale.
  await reg(saleTest, 2, "2031-07-15T09:00:00Z", "2031-07-15T09:30:00Z");
  await reg(saleDeleted, 2, "2031-07-15T09:00:00Z", "2031-07-15T09:30:00Z");

  // Money. Each invoice and payment needs a lot of its own.
  const spare = async () =>
    lot({ saleId: null, status: "ended", sold: true, hammer: 1, end: "2031-07-01T10:00:00Z" });
  const invoice = async (lotId: string, pence: number, raised: string) => {
    const [row] =
      await run(sql`INSERT INTO bid_invoice (lot_id, buyer_legal_entity_id, seller_legal_entity_id, total_pence, raised_at, due_at)
      VALUES (${lotId}, ${buyer}, ${seller}, ${pence}, ${at(raised)}, ${at(raised)}) RETURNING id`);
    return String(row?.id);
  };
  const payment = async (lotId: string, amount: number, invoiceId: string | null) => {
    const [row] =
      await run(sql`INSERT INTO payment (lot_id, buyer_id, amount, platform_fee, buyer_legal_entity_id, seller_legal_entity_id, status, invoice_id)
      VALUES (${lotId}, ${bidders[0] as string}, ${amount}, 0, ${buyer}, ${seller}, 'captured', ${invoiceId}) RETURNING id`);
    return String(row?.id);
  };
  const fulfilment = async (
    lotId: string,
    paymentId: string | null,
    status: string,
    cleared: string | null,
    collected: string | null,
    updated: string,
  ) => {
    await run(sql`INSERT INTO lot_fulfilment (lot_id, payment_id, status, payment_cleared_at, collected_at, updated_at)
      VALUES (${lotId}, ${paymentId}, ${status}::lot_fulfilment_status, ${cleared ? at(cleared) : null}, ${collected ? at(collected) : null}, ${at(updated)})`);
  };

  const lotInv1 = await spare();
  const lotInv2 = await spare();
  const lotInv3 = await spare();
  const lotInv4 = await spare();
  const inv1 = await invoice(lotInv1, 100_000, "2031-07-01T10:00:00Z");
  await invoice(lotInv2, 250_000, "2031-07-03T10:00:00Z");
  await invoice(lotInv3, 40_000, "2031-07-12T10:00:00Z");
  await invoice(lotInv4, 90_000, "2031-06-05T10:00:00Z");
  const p1 = await payment(lotInv1, 1000, inv1);
  await fulfilment(
    lotInv1,
    p1,
    "delivered",
    "2031-07-05T10:00:00Z",
    "2031-07-07T10:00:00Z",
    "2031-07-07T10:00:00Z",
  );
  const lotP2 = await spare();
  const p2 = await payment(lotP2, 500, null);
  await fulfilment(
    lotP2,
    p2,
    "ready_for_collection",
    "2031-07-13T10:00:00Z",
    null,
    "2031-07-13T10:00:00Z",
  );
  const lotP3 = await spare();
  const p3 = await payment(lotP3, 300, null);
  await fulfilment(
    lotP3,
    p3,
    "delivered",
    "2031-06-10T10:00:00Z",
    "2031-06-12T10:00:00Z",
    "2031-06-12T10:00:00Z",
  );
  const lotF2 = await spare();
  await fulfilment(
    lotF2,
    null,
    "in_transit",
    "2031-07-10T10:00:00Z",
    "2031-07-13T10:00:00Z",
    "2031-07-13T10:00:00Z",
  );
  // In transit with no hand-over time recorded: not a dispatch on any day (`updated_at` is not one).
  const lotF4 = await spare();
  await fulfilment(lotF4, null, "in_transit", null, null, "2031-07-13T12:00:00Z");
  // Delivered lots of closed sales: 1 day after sale A closed, 2 days after sale B, 2 days after E.
  await fulfilment(a1, null, "delivered", null, "2031-07-14T17:00:00Z", "2031-07-14T17:00:00Z");
  await fulfilment(b1, null, "delivered", null, "2031-07-12T17:00:00Z", "2031-07-12T17:00:00Z");
  await fulfilment(e1, null, "delivered", null, "2031-06-12T17:00:00Z", "2031-06-12T17:00:00Z");
  // Refunds to buyers: 200.00 now, 50.00 in the period before.
  const refund = async (paymentId: string, pence: number, when: string) => {
    await run(sql`INSERT INTO payment_refund (payment_id, idempotency_key, amount_pence, currency, source, created_at)
      VALUES (${paymentId}, ${`hm-${randomUUID()}`}, ${pence}, 'GBP', 'staff', ${at(when)})`);
  };
  await refund(p1, 20_000, "2031-07-06T10:00:00Z");
  await refund(p3, 5_000, "2031-06-11T10:00:00Z");

  const lotF3 = await spare();
  await fulfilment(
    lotF3,
    null,
    "awaiting_release",
    "2031-07-01T10:00:00Z",
    null,
    "2031-07-02T10:00:00Z",
  );

  const payout = async (
    entityId: string,
    status: string,
    net: number,
    created: string,
    processed: string | null,
  ) => {
    await run(sql`INSERT INTO payout (legal_entity_id, period_start, period_end, gross_amount, platform_fee, stripe_fee, net_amount, status, processed_at, created_at)
      VALUES (${entityId}, ${new Date(at(created).getTime() - 86_400_000)}, ${at(created)}, ${net}, 0, 0, ${net}, ${status}, ${processed ? at(processed) : null}, ${at(created)})`);
  };
  await payout(
    payoutSellers[0] as string,
    "paid",
    800,
    "2031-06-01T10:00:00Z",
    "2031-07-08T10:00:00Z",
  );
  await payout(
    payoutSellers[1] as string,
    "paid",
    200,
    "2031-07-02T10:00:00Z",
    "2031-07-08T11:00:00Z",
  );
  await payout(payoutSellers[2] as string, "scheduled", 1200, "2031-07-14T10:00:00Z", null);
  await payout(payoutSellers[3] as string, "failed", 300, "2031-07-13T10:00:00Z", null);

  // Consignments.
  const submission = async (
    status: string,
    created: string,
    reviewed: string | null,
    cat: string | null,
  ) => {
    const [row] =
      await run(sql`INSERT INTO item_submission (title, legal_entity_id, status, created_at, updated_at, reviewed_at)
      VALUES (${`sub-${tag}`}, ${seller}, ${status}::item_submission_status, ${at(created)}, ${at(reviewed ?? created)}, ${reviewed ? at(reviewed) : null}) RETURNING id`);
    if (cat)
      await run(
        sql`INSERT INTO submission_categories (submission_id, category_id) VALUES (${String(row?.id)}, ${cat})`,
      );
  };
  await submission("submitted", "2031-07-10T10:00:00Z", null, paintings);
  await submission("under_review", "2031-07-11T10:00:00Z", null, paintings);
  await submission("converted", "2031-07-09T10:00:00Z", "2031-07-12T10:00:00Z", null);
  await submission("draft", "2031-07-12T10:00:00Z", null, paintings);
  await submission("approved", "2031-06-01T10:00:00Z", "2031-06-03T10:00:00Z", paintings);

  // Compliance cases.
  const screening = async (review: string, created: string, reviewed: string | null) => {
    await run(sql`INSERT INTO kyc_watchlist_screening (user_id, provider_session_id, match_status, decision_outcome, screened_at, review_status, reviewed_at, created_at)
      VALUES (${bidders[0] as string}, ${`s-${randomUUID()}`}, 'possible_match', 'review', ${at(created)}, ${review}::aml_review_status, ${reviewed ? at(reviewed) : null}, ${at(created)})`);
  };
  const sof = async (status: string, created: string, reviewed: string | null) => {
    await run(sql`INSERT INTO source_of_funds (user_id, trigger, threshold_amount, exposure_amount, status, reviewed_at, created_at, updated_at)
      VALUES (${bidders[1] as string}, 'manual', 1, 1, ${status}::source_of_funds_status, ${reviewed ? at(reviewed) : null}, ${at(created)}, ${at(reviewed ?? created)})`);
  };
  await screening("pending", "2031-07-02T10:00:00Z", null);
  await screening("cleared", "2031-07-05T10:00:00Z", "2031-07-09T10:00:00Z");
  await screening("blocked", "2031-06-01T10:00:00Z", "2031-06-20T10:00:00Z");
  await sof("pending", "2031-07-11T10:00:00Z", null);
  await sof("approved", "2031-07-12T10:00:00Z", "2031-07-13T10:00:00Z");

  // Collections booked: one on 12 Jul, one on 17 Jul.
  const [venue] =
    await run(sql`INSERT INTO venue (legal_entity_id, name, address_line1, city, postcode, country)
    VALUES (${seller}, ${`venue-${tag}`}, '1 High Street', 'London', 'N1 1AA', 'GB') RETURNING id`);
  const booking = async (start: string, status = "booked") => {
    await run(sql`INSERT INTO collection_booking (legal_entity_id, venue_id, slot_start, slot_end, seat, collector_kind, collector_name, idempotency_key, request_fingerprint, status)
      VALUES (${buyer}, ${String(venue?.id)}, ${at(start)}, ${new Date(at(start).getTime() + 1_800_000)}, 1, 'self', 'Collector', ${randomUUID()}, ${randomUUID()}, ${status})`);
  };
  await booking("2031-07-12T10:00:00Z");
  await booking("2031-07-17T10:00:00Z");
  // Today two (one already collected, one cancelled and not counted, one still to come) and yesterday one.
  await booking("2031-07-15T08:00:00Z", "collected");
  await booking("2031-07-15T15:00:00Z");
  await booking("2031-07-15T16:00:00Z", "cancelled");
  await booking("2031-07-14T10:00:00Z", "collected");

  // Tonight's saleroom: two telephone bookings (one cancelled) and two absentee bids (one cancelled).
  const phone = async (status: string, idx: number) => {
    await run(sql`INSERT INTO telephone_bid_booking (sale_id, user_id, buyer_legal_entity_id, phone_e164, status)
      VALUES (${saleLive}, ${bidders[idx] as string}, ${buyer}, '+447700900000', ${status}::telephone_bid_booking_status)`);
  };
  await phone("confirmed", 0);
  await phone("cancelled", 1);
  const absentee = async (lotId: string, idx: number, status: string) => {
    await run(sql`INSERT INTO absentee_bid (lot_id, user_id, buyer_legal_entity_id, max_amount, status)
      VALUES (${lotId}, ${bidders[idx] as string}, ${buyer}, 100, ${status}::absentee_bid_status)`);
  };
  await absentee(l1, 0, "scheduled");
  await absentee(l2, 1, "cancelled");

  // Enquiries: three replies sent (two now, one in the period before) and one the sender wrote.
  const [enquiry] = await run(sql`INSERT INTO marketing_enquiry (topic, name, email, message)
    VALUES ('general', ${`hm-${tag}`}, ${`hm-${tag}@integration.test`}, 'Hello') RETURNING id`);
  const reply = async (when: string, direction = "outbound") => {
    await run(sql`INSERT INTO marketing_enquiry_message (enquiry_id, sent_by_user_id, subject, body, created_at, direction, provider_message_id, matched_by)
      VALUES (${String(enquiry?.id)}, ${direction === "outbound" ? staff : null}, 'Re', 'Thanks', ${at(when)}, ${direction},
        ${direction === "outbound" ? null : `pm-${randomUUID()}`}, ${direction === "outbound" ? null : "token"})`);
  };
  await reply("2031-07-10T10:00:00Z");
  await reply("2031-07-11T10:00:00Z");
  await reply("2031-06-11T10:00:00Z");
  await reply("2031-07-11T12:00:00Z", "inbound");

  return { saleA, saleB, saleC, tag };
}

async function withSeed<T>(
  body: (ctx: {
    fixture: Awaited<ReturnType<typeof seed>>;
    metrics: (r: StaffRoles, p: HomeMetricsPeriod, d?: string) => Promise<HomeMetricsDto>;
    reader: DrizzleAdminHomeMetricsReader;
    /** What other committed rows already show, read before the seed, for balances. */
    base: {
      admin: HomeMetricsDto;
      finance: HomeMetricsDto;
      readOnly: HomeMetricsDto;
      specialist: HomeMetricsDto;
      fulfilment: HomeMetricsDto;
      compliance: HomeMetricsDto;
    };
  }) => Promise<T>,
): Promise<void> {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const rollback = new Error("rollback_test_tx");
  try {
    await db.transaction(
      async (tx) => {
        const reader = new DrizzleAdminHomeMetricsReader(
          tx as unknown as Database,
          DEPARTMENTS.map((d) => d.slug),
        );
        const service = new AdminHomeMetricsService(reader, null, () => NOW);
        const metrics = async (roles: StaffRoles, period: HomeMetricsPeriod, dept = "all") => {
          const dto = await service.getMetrics({ staffRoles: roles, period, department: dept });
          return homeMetricsSchema.parse(dto);
        };
        const base = {
          admin: await metrics(["administrator"], "30d"),
          finance: await metrics(["finance"], "30d"),
          readOnly: await metrics(["read_only"], "30d"),
          specialist: await metrics(["specialist"], "30d", "paintings"),
          fulfilment: await metrics(["fulfilment"], "30d"),
          compliance: await metrics(["compliance"], "30d"),
        };
        const fixture = await seed({ tx });
        await body({ fixture, metrics, reader, base });
        throw rollback;
      },
      // One snapshot for the baseline and the answers: other tests commit and delete rows in this
      // database, and a row that appears between the two reads would shift a balance.
      { isolationLevel: "repeatable read" },
    );
  } catch (error) {
    if (error !== rollback) throw error;
  }
}

/** A balance as other committed rows already show it, so a seed is asserted as an addition. */
const was = (dto: HomeMetricsDto, id: string) => ({
  value: kpi(dto, id).value ?? 0,
  comparison: kpi(dto, id).comparison.value ?? 0,
});

const kpi = (dto: HomeMetricsDto, id: string) => {
  const found = dto.kpis.find((k) => k.id === id);
  if (!found) throw new Error(`no KPI ${id}`);
  return found;
};

describe.skipIf(!HAS_DB)("home metrics (integration)", () => {
  it("administrator: hammer, sell-through, unpaid and payouts, with comparisons and running totals", async () => {
    await withSeed(async ({ metrics, base }) => {
      const dto = await metrics(["administrator"], "30d");
      expect(dto.window).toEqual({ from: "2031-06-16", to: "2031-07-15" });
      expect(dto.kpis.map((k) => k.id)).toEqual([
        "hammer_total",
        "sell_through",
        "unpaid_over_7_days",
        "payouts_due",
      ]);

      const hammer = kpi(dto, "hammer_total");
      expect(hammer.value).toBe(750_000); // £7,500 in pence, the test sale and deleted lot left out
      expect(hammer.comparison).toEqual({ basis: "previous_period", value: 70_000 });
      expect(hammer.series.cumulative).toBe(true);
      expect(hammer.series.points).toHaveLength(30);
      expect(hammer.series.points.at(-1)?.value).toBe(750_000);
      const by = (day: string) => hammer.series.points.find((p) => p.at === day)?.value;
      expect(by("2031-07-09")).toBe(0);
      expect(by("2031-07-10")).toBe(50_000);
      expect(by("2031-07-12")).toBe(150_000);
      expect(by("2031-07-13")).toBe(750_000);

      const st = kpi(dto, "sell_through");
      expect(st.value).toBe(7_500); // 6 of 8 lots
      expect(st.comparison.value).toBe(5_000);
      expect(st.series.cumulative).toBe(false);

      const unpaid = kpi(dto, "unpaid_over_7_days");
      const unpaid0 = kpi(base.admin, "unpaid_over_7_days");
      expect(unpaid.value).toBe((unpaid0.value ?? 0) + 340_000);
      expect(unpaid.comparison).toEqual({
        basis: "balance_30_days_ago",
        value: (unpaid0.comparison.value ?? 0) + 90_000,
      });
      expect(unpaid.series.points.at(-1)?.value).toBe((unpaid0.value ?? 0) + 340_000);

      const due = kpi(dto, "payouts_due");
      const due0 = was(base.admin, "payouts_due");
      expect(due.value).toBe(due0.value + 150_000);
      expect(due.comparison).toEqual({
        basis: "balance_30_days_ago",
        value: due0.comparison + 80_000,
      });
    });
  });

  it("buckets days in London time: a lot closing at 00:30 BST on the clock-change night belongs to the London day", async () => {
    // 26 Oct 2031 is the Sunday the clocks go back, so that London day is 25 hours long. 24 Oct
    // 23:30Z is 00:30 BST on the 25th (a different UTC day); 25 Oct 23:30Z is 00:30 BST on the
    // 26th and 26 Oct 23:30Z is 23:30 GMT on the 26th: both on the long day.
    // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
    const db = createDb(process.env.DATABASE_URL!);
    const rollback = new Error("rollback_test_tx");
    const now = new Date("2031-10-28T12:00:00Z");
    try {
      await db.transaction(async (tx) => {
        const tag = randomUUID().slice(0, 8);
        const user = `hm-dst-${tag}`;
        await tx.execute(
          sql`INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at) VALUES (${user}, ${user}, ${`${user}@integration.test`}, true, now(), now())`,
        );
        const entityId = randomUUID();
        await tx.execute(
          sql`INSERT INTO legal_entity (id, display_name, kind, subkind, created_by_user_id, status) VALUES (${entityId}, ${`dst-${tag}`}, 'organisation', 'gallery', ${user}, 'approved')`,
        );
        const saleId = randomUUID();
        await tx.execute(
          sql`INSERT INTO sale (id, title, start_time, end_time, created_by_legal_entity_id, status) VALUES (${saleId}, ${`dst-${tag}`}, ${at("2031-10-20T09:00:00Z")}, ${at("2031-10-25T23:40:00Z")}, ${entityId}, 'ended')`,
        );
        for (const end of [
          "2031-10-24T23:30:00Z",
          "2031-10-25T23:30:00Z",
          "2031-10-26T23:30:00Z",
          "2031-10-27T00:10:00Z",
        ]) {
          await tx.execute(sql`INSERT INTO lot (title, auction_type, starting_price, current_price, start_time, end_time, seller_legal_entity_id, status, winner_id, sale_id)
            VALUES (${`dst-${tag}`}, 'english', 1, 100, ${at("2031-10-20T09:00:00Z")}, ${at(end)}, ${entityId}, 'ended', ${user}, ${saleId})`);
        }
        const service = new AdminHomeMetricsService(
          new DrizzleAdminHomeMetricsReader(
            tx as unknown as Database,
            DEPARTMENTS.map((d) => d.slug),
          ),
          null,
          () => now,
        );
        const dto = await service.getMetrics({
          staffRoles: ["administrator"],
          period: "7d",
          department: "all",
        });
        const hammer = dto.kpis.find((k) => k.id === "hammer_total");
        const daily = new Map(hammer?.series.points.map((p) => [p.at, p.value]));
        expect(daily.get("2031-10-24")).toBe(0);
        // 23:30Z on the 24th is already the 25th in London.
        expect(daily.get("2031-10-25")).toBe(10_000);
        // The 25-hour day holds both the 00:30 BST and the 23:30 GMT lot.
        expect(daily.get("2031-10-26")).toBe(30_000);
        // 00:10Z on the 27th is 00:10 GMT on the 27th.
        expect(daily.get("2031-10-27")).toBe(40_000);
        expect(dto.window).toEqual({ from: "2031-10-22", to: "2031-10-28" });
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
  });

  it("weekly for 90 days and a department filter narrows the lot figures", async () => {
    await withSeed(async ({ metrics }) => {
      const wk = await metrics(["administrator"], "90d");
      const hammer = kpi(wk, "hammer_total");
      expect(hammer.series.grain).toBe("week");
      expect(hammer.series.points).toHaveLength(13);
      expect(hammer.value).toBe(820_000); // the 10 Jun sale falls inside 90 days

      const paintings = await metrics(["administrator"], "30d", "paintings");
      expect(paintings.department).toBe("paintings");
      expect(kpi(paintings, "hammer_total").value).toBe(650_000);
      expect(kpi(paintings, "sell_through").value).toBe(6_667);
    });
  });

  it("By sale compares the last closed sale with the one before it, and names both", async () => {
    await withSeed(async ({ metrics, fixture }) => {
      const all = await metrics(["administrator"], "sale");
      expect(all.window).toBeNull();
      expect(all.sales?.latest?.id).toBe(fixture.saleA);
      expect(all.sales?.previous?.id).toBe(fixture.saleC);
      const hammer = kpi(all, "hammer_total");
      expect(hammer.value).toBe(600_000);
      expect(hammer.comparison.basis).toBe("previous_sale");
      expect(hammer.comparison.value).toBe(100_000);
      expect(hammer.comparison.sale?.id).toBe(fixture.saleA);
      expect(hammer.comparison.previousSale?.id).toBe(fixture.saleC);
      expect(hammer.comparison.sale?.department).toBe("paintings");
      expect(hammer.comparison.previousSale?.department).toBe("watches-clocks");
      expect(hammer.series.grain).toBe("sale");
      expect(hammer.series.points.map((p) => p.saleId)).toEqual([
        // oldest first: E (10 Jun), B, C, A
        expect.any(String),
        fixture.saleB,
        fixture.saleC,
        fixture.saleA,
      ]);
      expect(hammer.series.points.map((p) => p.value)).toEqual([70_000, 50_000, 100_000, 600_000]);
      // Balances stay "now"; flows that are not about a sale use the last 30 days.
      expect(kpi(all, "unpaid_over_7_days").window).toBe("now");

      const paintings = await metrics(["administrator"], "sale", "paintings");
      expect(paintings.sales?.latest?.id).toBe(fixture.saleA);
      expect(paintings.sales?.previous?.id).toBe(fixture.saleB);
      const h = kpi(paintings, "hammer_total");
      expect(h.comparison.value).toBe(50_000);
      expect(h.comparison.previousSale?.title).toContain("Sale B");
      expect(kpi(paintings, "sell_through").value).toBe(7_500);
      expect(kpi(paintings, "sell_through").comparison.value).toBe(5_000);

      const columns = all.charts.salesColumns?.sales;
      expect(columns?.map((s) => s.hammerPence)).toEqual([70_000, 50_000, 100_000, 600_000]);
      expect(columns?.at(-1)?.sale.id).toBe(fixture.saleA);
    });
  });

  it("sales performance: running hammer with the previous period lined up by day", async () => {
    await withSeed(async ({ metrics }) => {
      const dto = await metrics(["administrator"], "30d");
      const chart = dto.charts.salesPerformance;
      expect(chart?.grain).toBe("day");
      expect(chart?.current).toHaveLength(30);
      expect(chart?.previous).toHaveLength(30);
      expect(chart?.totalPence).toBe(750_000);
      expect(chart?.previousTotalPence).toBe(70_000);
      expect(chart?.current[0]?.dayNumber).toBe(1);
      expect(chart?.current.at(-1)?.at).toBe("2031-07-15");
      expect(chart?.current.find((p) => p.at === "2031-07-13")).toMatchObject({
        hammerRunningPence: 750_000,
        salesClosed: 1,
      });
      // 10 Jun is day 25 of the previous period (16 May is day 1).
      expect(chart?.previous.find((p) => p.at === "2031-06-10")?.salesClosed).toBe(1);
      expect(chart?.previous.at(-1)?.hammerRunningPence).toBe(70_000);
    });
  });

  it("sell-through by department: every department in registry order, with the house average", async () => {
    await withSeed(async ({ metrics }) => {
      const dto = await metrics(["administrator"], "30d");
      const chart = dto.charts.sellThroughByDepartment;
      expect(chart?.rows.map((r) => r.department)).toEqual(DEPARTMENTS.map((d) => d.slug));
      const row = (slug: string) => chart?.rows.find((r) => r.department === slug);
      expect(row("paintings")).toMatchObject({
        closedLots: 6,
        soldLots: 4,
        sellThroughBps: 6_667,
        previousSellThroughBps: 5_000,
        bidsPerLotHundredths: 100, // 6 bids on 6 closed lots
      });
      expect(row("watches-clocks")).toMatchObject({
        closedLots: 2,
        soldLots: 2,
        sellThroughBps: 10_000,
      });
      expect(row("sculpture")).toMatchObject({
        closedLots: 0,
        sellThroughBps: null,
        bidsPerLotHundredths: null,
      });
      expect(chart?.houseSellThroughBps).toBe(7_500);

      const bySale = await metrics(["administrator"], "sale");
      const rows = bySale.charts.sellThroughByDepartment?.rows;
      expect(rows?.find((r) => r.department === "paintings")?.sale?.title).toContain("Sale A");
    });
  });

  it("money pipeline: two groups over the last 30 days, also under By sale", async () => {
    await withSeed(async ({ metrics }) => {
      for (const period of ["30d", "sale"] as const) {
        const dto = await metrics(["administrator"], period);
        expect(dto.charts.moneyPipeline).toEqual({
          windowDays: 30,
          fromBuyers: { invoicedPence: 390_000, paidPence: 100_000, unpaidPence: 290_000 },
          toSellers: {
            owedPence: 170_000,
            paidOutPence: 20_000,
            duePence: 150_000,
            failedPence: 30_000,
          },
        });
      }
    });
  });

  it("finance: cash in and out, payouts, ageing of unpaid invoices", async () => {
    await withSeed(async ({ metrics, base }) => {
      const dto = await metrics(["finance"], "30d");
      expect(dto.kpis.map((k) => k.id)).toEqual([
        "cash_in",
        "unpaid_over_7_days",
        "payouts_due",
        "refunded",
      ]);
      expect(kpi(dto, "cash_in").value).toBe(150_000);
      expect(kpi(dto, "cash_in").comparison.value).toBe(30_000);
      expect(kpi(dto, "refunded")).toMatchObject({
        value: 20_000,
        unit: "pence",
        riseIsGood: false,
      });
      expect(kpi(dto, "refunded").comparison.value).toBe(5_000);
      expect(Object.keys(dto.charts).sort()).toEqual([
        "cashInOut",
        "moneyPipeline",
        "unpaidInvoicesByAge",
      ]);
      const flow = dto.charts.cashInOut;
      expect(flow?.cashIn.at(-1)?.runningPence).toBe(150_000);
      expect(flow?.cashOut.at(-1)?.runningPence).toBe(100_000);
      expect(flow?.cashIn.find((p) => p.at === "2031-07-05")?.runningPence).toBe(100_000);
      const seeded = [
        { id: "d0_7", count: 1, pence: 40_000 },
        { id: "d8_14", count: 1, pence: 250_000 },
        { id: "d15_30", count: 0, pence: 0 },
        { id: "d31_60", count: 1, pence: 90_000 },
        { id: "d61_plus", count: 0, pence: 0 },
      ];
      const before = base.finance.charts.unpaidInvoicesByAge?.buckets ?? [];
      expect(dto.charts.unpaidInvoicesByAge?.buckets).toEqual(
        seeded.map((b, i) => ({
          id: b.id,
          count: b.count + (before[i]?.count ?? 0),
          pence: b.pence + (before[i]?.pence ?? 0),
        })),
      );
    });
  });

  it("specialist: department sell-through, consignments, the last eight sales and the funnel", async () => {
    await withSeed(async ({ metrics, fixture }) => {
      const dto = await metrics(["specialist"], "30d", "paintings");
      expect(dto.kpis.map((k) => k.id)).toEqual([
        "consignments_received",
        "lots_published",
        "sell_through",
        "days_to_decide",
      ]);
      expect(kpi(dto, "consignments_received").value).toBe(2); // the two painted submissions; draft left out
      expect(kpi(dto, "consignments_received").comparison.value).toBe(1);
      // Nothing records when a lot was published yet: null and the marker, never 0.
      expect(kpi(dto, "lots_published")).toMatchObject({ value: null, notYetAvailable: true });
      // Painted submissions decided in the period: none now; one (2 days) in the period before.
      expect(kpi(dto, "days_to_decide").value).toBeNull();
      expect(kpi(dto, "days_to_decide").comparison.value).toBe(20);
      expect(dto.charts.consignmentsFunnel?.stages).toEqual([
        { id: "received", count: 2 },
        { id: "reviewed", count: 0 },
        { id: "accepted", count: 0 },
        { id: "converted", count: 0 },
      ]);
      const sales = dto.charts.sellThroughBySale?.sales;
      expect(sales?.map((s) => s.sale.department)).toEqual(["paintings", "paintings", "paintings"]);
      expect(sales?.at(-1)).toMatchObject({ closedLots: 4, soldLots: 3, sellThroughBps: 7_500 });
      expect(sales?.at(-1)?.sale.id).toBe(fixture.saleA);

      const all = await metrics(["specialist"], "30d");
      expect(kpi(all, "days_to_decide").value).toBe(30); // 3 days, in tenths
      expect(kpi(all, "days_to_decide").unit).toBe("days");
      expect(all.charts.consignmentsFunnel?.stages).toEqual([
        { id: "received", count: 3 },
        { id: "reviewed", count: 1 },
        { id: "accepted", count: 1 },
        { id: "converted", count: 1 },
      ]);
    });
  });

  it("clerk: tonight's lots, bids, registrations and bidders by London hour, and where the bidding is", async () => {
    await withSeed(async ({ metrics }) => {
      const dto = await metrics(["saleroom_clerk"], "90d"); // the period is ignored
      expect(dto.kpis.map((k) => k.id)).toEqual([
        "lots_tonight",
        "bidders_registered",
        "telephone_lines",
        "absentee_bids",
      ]);
      // The test sale's and the deleted sale's lots closing tonight are not counted.
      expect(kpi(dto, "lots_tonight")).toMatchObject({ value: 3, window: "tonight" });
      const lots = kpi(dto, "lots_tonight");
      expect(lots.series.grain).toBe("hour");
      expect(lots.series.points.map((p) => p.at).slice(0, 2)).toEqual([
        "2031-07-15T00",
        "2031-07-15T01",
      ]);
      // Lots closing tonight are scheduled, so the series covers the whole London day and the
      // evening hours already hold what is booked: 19:45 London, then 20:05 and 20:10.
      expect(lots.series.points).toHaveLength(24);
      expect(lots.series.points.at(-1)?.at).toBe("2031-07-15T23");
      const lotsByHour = new Map(lots.series.points.map((p) => [p.at, p.value]));
      expect(lotsByHour.get("2031-07-15T18")).toBe(0);
      expect(lotsByHour.get("2031-07-15T19")).toBe(1);
      expect(lotsByHour.get("2031-07-15T20")).toBe(3);
      expect(lotsByHour.get("2031-07-15T23")).toBe(3);
      expect(kpi(dto, "bidders_registered").value).toBe(1); // today's registrations, test and deleted sales left out
      expect(kpi(dto, "bidders_registered").comparison.basis).toBe("previous_day");
      expect(kpi(dto, "telephone_lines").value).toBe(1); // the cancelled booking is not a line
      expect(kpi(dto, "absentee_bids").value).toBe(1); // the cancelled absentee bid is not counted
      expect(kpi(dto, "absentee_bids").unit).toBe("count");
      expect(dto.charts.tonightBidding?.slots).toEqual([
        { startsAt: "2031-07-15T18:45:00.000Z", lots: 1, bids: 1 },
        // Every bid on the lot counts, including yesterday's.
        { startsAt: "2031-07-15T19:00:00.000Z", lots: 2, bids: 3 },
      ]);
      expect(dto.charts.registrations?.grain).toBe("hour");
      expect(dto.charts.registrations?.points.at(-1)?.runningCount).toBe(1);
    });
  });

  it("fulfilment: to dispatch, days to dispatch, dispatch by day with booked days, waiting by age", async () => {
    await withSeed(async ({ metrics, base }) => {
      const dto = await metrics(["fulfilment"], "30d");
      expect(dto.kpis.map((k) => k.id)).toEqual([
        "to_dispatch",
        "collections_today",
        "delivered",
        "sale_to_delivered",
      ]);
      const dispatch0 = was(base.fulfilment, "to_dispatch");
      expect(kpi(dto, "to_dispatch").value).toBe(dispatch0.value + 2);
      expect(kpi(dto, "to_dispatch").comparison.value).toBe(dispatch0.comparison);
      // Two bookings today that count (collected and still to come), one yesterday.
      expect(kpi(dto, "collections_today")).toMatchObject({
        value: 2,
        window: "now",
        kind: "balance",
        comparison: { basis: "previous_day", value: 1 },
      });
      expect(kpi(dto, "collections_today").series.points.at(-1)?.value).toBe(2);
      // Delivered lots of closed sales, by when they were handed over (a lot with no sale is left out).
      expect(kpi(dto, "delivered").value).toBe(2);
      expect(kpi(dto, "delivered").comparison.value).toBe(1);
      // 1 day after sale A closed and 2 days after sale B: 1.5 days, in tenths; 2 days before.
      expect(kpi(dto, "sale_to_delivered")).toMatchObject({ value: 15, unit: "days" });
      expect(kpi(dto, "sale_to_delivered").comparison.value).toBe(20);
      const chart = dto.charts.dispatch;
      expect(chart?.points.find((p) => p.at === "2031-07-07")?.dispatched).toBe(1);
      expect(chart?.points.find((p) => p.at === "2031-07-13")?.dispatched).toBe(1); // lotF4 has no hand-over time and is not counted
      expect(chart?.points.find((p) => p.at === "2031-07-12")?.booked).toBe(1);
      expect(chart?.bookedAhead).toHaveLength(7);
      expect(chart?.bookedAhead.find((p) => p.at === "2031-07-17")?.count).toBe(1);
      const waiting0 = base.fulfilment.charts.waitingByAge?.buckets ?? [];
      expect(dto.charts.waitingByAge?.buckets).toEqual(
        [
          { id: "d0_1", count: 0 },
          { id: "d2_3", count: 1 },
          { id: "d4_7", count: 0 },
          { id: "d8_14", count: 1 },
          { id: "d15_plus", count: 0 },
        ].map((b, i) => ({ id: b.id, count: b.count + (waiting0[i]?.count ?? 0) })),
      );
    });
  });

  it("compliance: open cases, days to clear, cases opened and closed, open cases by age", async () => {
    await withSeed(async ({ metrics, base }) => {
      const dto = await metrics(["compliance"], "30d");
      expect(dto.kpis.map((k) => k.id)).toEqual([
        "source_of_funds_open",
        "aml_matches",
        "data_requests_open",
        "days_to_clear",
      ]);
      const sof0 = was(base.compliance, "source_of_funds_open");
      expect(kpi(dto, "source_of_funds_open").value).toBe(sof0.value + 1);
      expect(kpi(dto, "source_of_funds_open").comparison.value).toBe(sof0.comparison);
      const aml0 = was(base.compliance, "aml_matches");
      expect(kpi(dto, "aml_matches").value).toBe(aml0.value + 1);
      expect(kpi(dto, "aml_matches").comparison).toEqual({
        basis: "balance_30_days_ago",
        value: aml0.comparison + 1,
      });
      expect(kpi(dto, "data_requests_open")).toMatchObject({ value: null, notYetAvailable: true });
      expect(kpi(dto, "days_to_clear").value).toBe(80); // (4 + 1 + 19) / 3 days, in tenths
      expect(kpi(dto, "days_to_clear").comparison.value).toBeNull();
      const flow = dto.charts.caseFlow?.points;
      const opened = flow?.reduce((t, p) => t + p.opened, 0);
      const closed = flow?.reduce((t, p) => t + p.closed, 0);
      expect(opened).toBe(4);
      expect(closed).toBe(3);
      expect(flow?.find((p) => p.at === "2031-07-09")).toMatchObject({ opened: 0, closed: 1 });
      expect(flow?.find((p) => p.at === "2031-07-12")).toMatchObject({ opened: 1, closed: 0 });
      const cases0 = base.compliance.charts.openCasesByAge?.buckets ?? [];
      expect(dto.charts.openCasesByAge?.buckets).toEqual(
        [
          { id: "d0_7", count: 1 },
          { id: "d8_14", count: 1 },
          { id: "d15_30", count: 0 },
          { id: "d31_60", count: 0 },
          { id: "d61_plus", count: 0 },
        ].map((b, i) => ({ id: b.id, count: b.count + (cases0[i]?.count ?? 0) })),
      );
      // Ageing for compliance has no amount column.
      expect(JSON.stringify(dto)).not.toMatch(/pence/i);
    });
  });

  it("client services: replies sent, registrations approved, and the figures nothing records yet", async () => {
    await withSeed(async ({ metrics }) => {
      const dto = await metrics(["client_services"], "30d");
      expect(dto.kpis.map((k) => k.id)).toEqual([
        "messages_answered",
        "reply_time",
        "onboarding_issues",
        "registrations_approved",
      ]);
      // Staff replies only: the sender's own message is not an answer.
      expect(kpi(dto, "messages_answered").value).toBe(2);
      expect(kpi(dto, "messages_answered").comparison.value).toBe(1);
      for (const id of ["reply_time", "onboarding_issues"]) {
        expect(kpi(dto, id)).toMatchObject({ value: null, notYetAvailable: true });
        expect(kpi(dto, id).comparison.value).toBeNull();
      }
      // Four approvals in the period (test and deleted sales left out), one in the period before.
      expect(kpi(dto, "registrations_approved").value).toBe(4);
      expect(kpi(dto, "registrations_approved").comparison.value).toBe(1);
      expect(dto.charts.registrations?.grain).toBe("day");
      expect(dto.charts.registrations?.points.at(-1)?.runningCount).toBe(5);
    });
  });

  it("sales manager: bidders approved and bids per lot, from real sales only", async () => {
    await withSeed(async ({ metrics }) => {
      const dto = await metrics(["sales_manager"], "30d");
      // No finance access, so the hammer total is shown as lots sold.
      expect(dto.kpis.map((k) => k.id)).toEqual([
        "lots_sold",
        "sell_through",
        "bidders_approved",
        "bids_per_lot",
      ]);
      // Each bidder once, at their first approval: the first two bidders, not the third (whose
      // approvals are on a test sale and a deleted sale, or in the period before).
      expect(kpi(dto, "bidders_approved").value).toBe(2);
      expect(kpi(dto, "bidders_approved").comparison.value).toBe(1);
      // Eight closed lots in the period drew 6 bids: 0.75 a lot, in hundredths.
      expect(kpi(dto, "bids_per_lot")).toMatchObject({ value: 75, unit: "ratio" });
      expect(kpi(dto, "bids_per_lot").comparison.value).toBe(0);
    });
  });

  it("leaves test sales and deleted sales out of lots ending, bids, bidders and registrations", async () => {
    await withSeed(async ({ reader }) => {
      // Today in London (BST): 23:00Z the day before to 23:00Z.
      const range = {
        start: new Date("2031-07-14T23:00:00Z"),
        end: new Date("2031-07-15T23:00:00Z"),
      };
      const total = async (kind: Parameters<typeof reader.flow>[0]["kind"]) => {
        const rows = await reader.flow({ kind, range, grain: "day", department: null });
        return rows.reduce((t, r) => t + r.n, 0);
      };
      expect(await total("lots_ending")).toBe(3);
      expect(await total("bids")).toBe(3);
      expect(await total("bidders_first_seen")).toBe(2);
      expect(await total("registrations")).toBe(1);
      expect(await total("registrations_approved")).toBe(1);
    });
  });

  it("without finance.read nothing money comes back, for any role set or period", async () => {
    await withSeed(async ({ metrics, base }) => {
      const roleSets: StaffRoles[] = [
        ["read_only"],
        ["sales_manager"],
        ["specialist"],
        ["saleroom_clerk"],
        ["fulfilment"],
        ["compliance"],
        ["client_services", "cataloguer"],
        ["specialist", "fulfilment", "compliance"],
      ];
      for (const roles of roleSets) {
        for (const period of ["7d", "30d", "90d", "sale"] as const) {
          const dto = await metrics(roles, period);
          const json = JSON.stringify(dto);
          expect(json, `${roles.join("+")} ${period}`).not.toMatch(/pence/i);
          expect(dto.kpis.every((k) => k.unit !== "pence")).toBe(true);
          for (const money of [
            "salesPerformance",
            "salesColumns",
            "moneyPipeline",
            "cashInOut",
            "unpaidInvoicesByAge",
          ]) {
            expect(dto.charts).not.toHaveProperty(money);
          }
        }
      }
      // A read-only person still sees the house, as counts and rates.
      const readOnly = await metrics(["read_only"], "30d");
      expect(readOnly.kpis.map((k) => [k.id, k.unit])).toEqual([
        ["sell_through", "rate"],
        ["lots_sold", "count"],
        ["bidders_approved", "count"],
        ["bids_per_lot", "ratio"],
      ]);
      expect(kpi(readOnly, "bidders_approved").value).toBe(
        (kpi(base.readOnly, "bidders_approved").value ?? 0) + 2,
      );
    });
  });

  it("a person with several roles gets the union", async () => {
    await withSeed(async ({ metrics }) => {
      const dto = await metrics(["fulfilment", "finance"], "30d");
      expect(dto.roles.map((r) => r.role)).toEqual(["finance", "fulfilment"]);
      expect(dto.kpis.map((k) => k.id)).toEqual([
        "cash_in",
        "unpaid_over_7_days",
        "payouts_due",
        "refunded",
        "to_dispatch",
        "collections_today",
        "delivered",
        "sale_to_delivered",
      ]);
    });
  });
});
