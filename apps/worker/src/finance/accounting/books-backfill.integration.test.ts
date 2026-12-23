import { randomUUID } from "node:crypto";
import { closeDb, createDb } from "@auction/db";
import type { Database } from "@auction/db";
import {
  DrizzleShopAccountingFactsReader,
  createAccountingRepositories,
} from "@auction/persistence/repositories";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DrizzleBooksBackfillReader } from "../../repositories/drizzle-books-backfill.reader.js";
import { holdAccountingTablesLock } from "../../testing/accounting-tables-lock.js";
import { AccountingProjection } from "./accounting-projection.service.js";
import { BooksBackfill } from "./books-backfill.service.js";

const OWNER_URL = process.env.DATABASE_URL;
const WORKER_URL = process.env.DATABASE_URL_WORKER;
const HAS_DB = Boolean(OWNER_URL);

/**
 * Synthetic fixtures only. Each case gets a month of its own in the past, so cases never share
 * rows: the months are consecutive from a random start (a random month per case collides now and
 * then, and the orders and events a case leaves behind would count in the other case's window).
 */
const MONTHS = 40 * 12;
const firstMonth = Math.floor(Math.random() * MONTHS);
let windowsUsed = 0;
function window() {
  const index = (firstMonth + windowsUsed++) % MONTHS;
  const year = 1950 + Math.floor(index / 12);
  const month = index % 12;
  const since = new Date(Date.UTC(year, month, 1));
  return {
    since,
    before: new Date(Date.UTC(year, month, 28)),
    paidAt: (d: number) => new Date(Date.UTC(year, month, d, 12)),
  };
}

/** A paid Shop order, one print collected in London, paid at `paidAt`; the database numbers it. */
async function seedPaidOrder(
  db: Database,
  paidAt: Date,
  partyId?: string,
  options: {
    /** Delivery outside the UK: 50.00 on top of the print, its VAT not yet known. */
    outsideUk?: boolean;
    status?: "paid" | "partially_refunded" | "refunded";
  } = {},
) {
  const fulfilment = options.outsideUk ? "international_quotation" : "collect_brunswick";
  const surcharge = options.outsideUk ? 5000 : 0;
  const tag = randomUUID().slice(0, 8);
  const subject = `shop-history-${tag}`;
  const party =
    partyId ??
    ((
      await db.execute<{ id: string }>(
        sql`insert into shop_party (display_name, kind) values (${`Buyer ${tag}`}, 'person') returning id`,
      )
    ).rows[0]?.id as string);
  const product = await db.execute<{ id: string }>(
    sql`insert into shop_product (slug, title) values (${`hist-${tag}`}, ${`Print ${tag}`}) returning id`,
  );
  const variant = await db.execute<{ id: string }>(
    sql`insert into shop_product_variant (product_id, sku, price_pence)
        values (${product.rows[0]?.id}, ${`HIST-${tag}`}, 30000) returning id`,
  );
  await db.execute(
    sql`insert into shop_user_profile (identity_subject_id, email, name)
        values (${subject}, ${`${subject}@integration.test`}, ${`Ada ${tag}`})`,
  );
  const order = await db.execute<{ id: string }>(
    sql`insert into shop_order
          (identity_subject_id, fulfilment, merchandise_subtotal_pence, framing_subtotal_pence,
           fulfilment_surcharge_pence, fulfilment_vat_pence, total_pence, idempotency_key, buyer_party_id)
        values (${subject}, ${fulfilment}, 30000, 0, ${surcharge}, null, ${30000 + surcharge}, ${`hist-${tag}`}, ${party})
        returning id`,
  );
  const orderId = order.rows[0]?.id as string;
  await db.execute(
    sql`insert into shop_order_line (order_id, product_variant_id, unit_price_pence)
        values (${orderId}, ${variant.rows[0]?.id}, 30000)`,
  );
  await db.execute(
    sql`update shop_order set status = 'paid', paid_at = ${paidAt.toISOString()}::timestamptz where id = ${orderId}`,
  );
  if (options.status && options.status !== "paid") {
    await db.execute(sql`update shop_order set status = ${options.status} where id = ${orderId}`);
  }
  const numbered = await db.execute<{ invoice_number: string }>(
    sql`select invoice_number from shop_order where id = ${orderId}`,
  );
  return { orderId, partyId: party, invoiceNumber: numbered.rows[0]?.invoice_number as string };
}

holdAccountingTablesLock({ beforeAll, afterAll });

describe.skipIf(!HAS_DB)("Books backfill (integration)", { timeout: 60_000 }, () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const owner = createDb(OWNER_URL!);
  const worker = createDb(WORKER_URL || (OWNER_URL as string));

  afterAll(async () => {
    await owner.execute(sql`
      update accounting_source_setting
         set xero_mode = case product when 'bid' then 'live' else 'off' end, books_mode = 'off'`);
    await closeDb(owner);
    await closeDb(worker);
  });

  async function aim(shop: string, bid = "off") {
    await owner.execute(sql`
      update accounting_source_setting
         set xero_mode = case product when 'bid' then ${bid === "off" ? "live" : "off"} else 'off' end,
             books_mode = case product when 'shop' then ${shop} when 'bid' then ${bid} else 'off' end`);
  }

  it("backfill projects a window's Shop events again for the current target, once", async () => {
    const w = window();
    const order = await seedPaidOrder(owner, w.paidAt(3));
    const lines = await owner.execute<{ id: string }>(
      sql`select id from shop_order_line where order_id = ${order.orderId}`,
    );
    await owner.execute(sql`
      insert into domain_events (aggregate_type, aggregate_id, event_type, payload, schema_version, producer, occurred_at)
      values ('shop_order', ${order.orderId}, 'shop.accounting.order_paid',
              ${JSON.stringify({ schemaVersion: 1, orderId: order.orderId, lineIds: lines.rows.map((r) => r.id), paidAt: w.paidAt(3).toISOString() })}::jsonb,
              1, 'shop-api', ${w.paidAt(3).toISOString()}::timestamptz)`);
    await aim("dry_run");
    const repos = createAccountingRepositories(worker, { now: () => new Date() });
    const projection = new AccountingProjection({
      facts: {
        invoiceRaised: vi.fn(),
        paymentCaptured: vi.fn(),
        paymentRefunded: vi.fn(),
      } as never,
      shopFacts: new DrizzleShopAccountingFactsReader(worker),
      settings: repos.settingReader,
      registry: repos.registry,
      books: {
        lookup: repos.lookup,
        creditNotes: repos.creditNotes,
        transitions: repos.transitions,
      },
    });
    const backfill = new BooksBackfill({
      reader: new DrizzleBooksBackfillReader(worker),
      projection,
      settings: repos.settingReader,
    });
    const input = {
      product: "shop" as const,
      from: w.since,
      to: w.before,
      afterId: null,
      maxUnsent: 100_000,
    };

    const dry = await backfill.run({ ...input, dryRun: true });
    expect(dry).toMatchObject({
      events: 1,
      projected: 1,
      created: 0,
      wouldCreate: 3,
      next: null,
    });
    const count = async () =>
      (
        await owner.execute(
          sql`select 1 from accounting_document
              where lax_reference like ${`%${order.orderId}%`} or lax_reference like ${`%${order.partyId}%`}`,
        )
      ).rows.length;
    expect(await count()).toBe(0);

    const first = await backfill.run({ ...input, dryRun: false });
    expect(first).toMatchObject({ events: 1, projected: 1, created: 3, next: null });
    const second = await backfill.run({ ...input, dryRun: false });
    expect(second).toMatchObject({ projected: 1, created: 0, replayed: 3 });
    expect(await count()).toBe(3);
    // Once queued, a dry run sees all three as held already, and never creates one.
    expect(await backfill.run({ ...input, dryRun: true })).toMatchObject({
      wouldCreate: 0,
      replayed: 3,
    });

    // A full queue (the target already holds unsent documents) stops the run before it adds more.
    const full = await backfill.run({ ...input, maxUnsent: 1, dryRun: false });
    expect(full.waiting).toEqual({ eventId: expect.any(Number), reason: "queue_full" });

    // A Bid backfill of the same window reads none of the Shop's events.
    await aim("dry_run", "dry_run");
    expect((await backfill.run({ ...input, product: "bid", dryRun: false })).events).toBe(0);
  });

  it("the reader resumes a backfill window after the cursor, one event at a time", async () => {
    const w = window();
    // The window is a random month, and other cases (and files) leave `order_paid` events in
    // theirs, so this case reads an event type of its own: nothing else can share its window.
    const eventType = `test.history_reader_cursor.${randomUUID()}`;
    const ids: number[] = [];
    for (const day of [3, 4]) {
      const at = w.paidAt(day).toISOString();
      const row = await owner.execute<{ id: string }>(sql`
          insert into domain_events (aggregate_type, aggregate_id, event_type, payload, schema_version, producer, occurred_at)
          values ('shop_order', ${randomUUID()}, ${eventType}, '{}'::jsonb, 1, 'shop-api', ${at}::timestamptz)
          returning id`);
      ids.push(Number(row.rows[0]?.id));
    }
    const reader = new DrizzleBooksBackfillReader(worker);
    const page = (afterId: number | null) =>
      reader.eventsInWindow({
        eventTypes: [eventType],
        from: w.since,
        to: w.before,
        afterId,
        limit: 1,
      });
    const first = await page(null);
    expect(first.map((e) => e.id)).toEqual([ids[0]]);
    const second = await page(first[0]?.id ?? null);
    expect(second.map((e) => e.id)).toEqual([ids[1]]);
    expect(await page(second[0]?.id ?? null)).toEqual([]);
  });
});
