import { randomUUID } from "node:crypto";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { runMigrationsPerTransaction } from "./migrate-runner.js";
import { applyPayoutModesBackfill, reportPayoutModesBackfill } from "./payout-modes-backfill.js";
import {
  migrationTestDatabaseUrl as migrationUrl,
  withTemporaryDatabase,
} from "./testing/temporary-database.js";

/**
 * The open-payout part of the backfill against a real database: sellers with several open payouts
 * are combined, the bills raised when those payouts were created are cancelled so each payout is
 * billed again when it stops taking lines, and the one-open-payout index is built once no seller
 * has more than one. A dry run lists exactly what `--apply` then does.
 */

type Seller = { id: string; staff: string };

async function seller(pool: pg.Pool): Promise<Seller> {
  const staff = `open-${randomUUID()}`;
  await pool.query(
    `insert into "user" (id, name, email, email_verified, created_at, updated_at)
     values ($1, $1, $2, true, now(), now())`,
    [staff, `${staff}@integration.test`],
  );
  const { rows } = await pool.query<{ id: string }>(
    `insert into legal_entity (kind, subkind, display_name, created_by_user_id)
     values ('organisation', 'gallery', 'Seller', $1) returning id`,
    [staff],
  );
  return { id: (rows[0] as { id: string }).id, staff };
}

let day = 0;
async function openPayout(
  pool: pg.Pool,
  who: Seller,
  seed: { net?: string; failureReason?: string; version?: number } = {},
): Promise<string> {
  day += 1;
  const created = `2026-11-${String(day).padStart(2, "0")}T10:00:00Z`;
  const net = seed.net ?? "100.00";
  const { rows } = await pool.query<{ id: string }>(
    `insert into payout (legal_entity_id, period_start, period_end, gross_amount, platform_fee,
                         stripe_fee, net_amount, failure_reason, bill_version, created_at)
     values ($1, $4::timestamptz - interval '2 day', $4::timestamptz - interval '1 day', $2, 0, 0, $2,
             $3, $5, $4::timestamptz)
     returning id`,
    [who.id, net, seed.failureReason ?? null, created, seed.version ?? 1],
  );
  return (rows[0] as { id: string }).id;
}

async function payment(pool: pg.Pool, who: Seller): Promise<string> {
  const one = async (text: string, values: unknown[]) =>
    ((await pool.query<{ id: string }>(text, values)).rows[0] as { id: string }).id;
  const buyer = await one(
    `insert into legal_entity (kind, subkind, display_name, created_by_user_id)
     values ('individual', 'private_collector', 'Buyer', $1) returning id`,
    [who.staff],
  );
  const sale = await one(
    `insert into sale (title, start_time, end_time, created_by_legal_entity_id)
     values ('Sale', now(), now() + interval '1 day', $1) returning id`,
    [who.id],
  );
  const lot = await one(
    `insert into lot (sale_id, title, auction_type, starting_price, current_price, start_time, end_time, seller_legal_entity_id)
     values ($1, 'Lot', 'english', 0, 0, now(), now() + interval '1 day', $2) returning id`,
    [sale, who.id],
  );
  return await one(
    `insert into payment (lot_id, buyer_id, buyer_legal_entity_id, seller_legal_entity_id, amount, platform_fee)
     values ($1, $2, $3, $4, 1000, 0) returning id`,
    [lot, who.staff, buyer, who.id],
  );
}

async function line(
  pool: pg.Pool,
  payoutId: string,
  kind: "refund" | "adjustment",
  amount: string,
  paymentId: string | null,
  who: Seller,
  refundPence: number | null = null,
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `insert into payout_line (payout_id, payment_id, amount, kind, created_by_user_id, note, buyer_refund_pence)
     values ($1, $2, $3, $4, $5, 'fixture', $6) returning id`,
    [payoutId, paymentId, amount, kind, kind === "adjustment" ? who.staff : null, refundPence],
  );
  return (rows[0] as { id: string }).id;
}

async function heldLine(
  pool: pg.Pool,
  who: Seller,
  kind: "refund" | "dispute",
  amount: string,
  paymentId: string,
  refundPence: number | null = null,
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `insert into payout_line (payout_id, payment_id, amount, kind, note, buyer_refund_pence,
                              held_at, held_reason, held_cause, held_legal_entity_id)
     values (null, $1, $2, $3, 'fixture', $4, now(), 'held while frozen', $5, $6) returning id`,
    [paymentId, amount, kind, refundPence, kind === "refund" ? "refund" : "dispute", who.id],
  );
  return (rows[0] as { id: string }).id;
}

type BillState = "pending" | "parked" | "issued";
/** The bill raised for a payout when it was created, in the state a release left it in. */
async function bill(
  pool: pg.Pool,
  payoutId: string,
  state: BillState,
  gross = 10000,
  reference = `LAX-BID-BILL-${payoutId}`,
): Promise<string> {
  const base = [
    reference,
    `domain_event:${randomUUID()}`,
    gross,
    state === "pending" ? "pending" : state === "parked" ? "needs_review" : "issued",
  ];
  const { rows } = await pool.query<{ id: string }>(
    state === "issued"
      ? `insert into accounting_document (product, legal_entity, kind, lax_reference, source_event_ref,
              payload, net_pence, vat_pence, gross_pence, state, provider, target_provider, target_mode,
              provider_id, provider_number, attempts)
         values ('bid', 'london_auction_xchange', 'bill', $1, $2, '{}'::jsonb, $3, 0, $3, $4, 'books',
                 'books', 'live', 'zb-1', 'B-1', 1) returning id`
      : state === "parked"
        ? `insert into accounting_document (product, legal_entity, kind, lax_reference, source_event_ref,
                payload, net_pence, vat_pence, gross_pence, state, review_lookup, needs_review_reason)
           values ('bid', 'london_auction_xchange', 'bill', $1, $2, '{}'::jsonb, $3, 0, $3, $4, 'clear',
                   'accounting_parked_seller_payout_treatment') returning id`
        : `insert into accounting_document (product, legal_entity, kind, lax_reference, source_event_ref,
                payload, net_pence, vat_pence, gross_pence, state)
           values ('bid', 'london_auction_xchange', 'bill', $1, $2, '{}'::jsonb, $3, 0, $3, $4)
           returning id`,
    base,
  );
  return (rows[0] as { id: string }).id;
}

const report = async (pool: pg.Pool) => {
  const client = await pool.connect();
  try {
    return await reportPayoutModesBackfill(client);
  } finally {
    client.release();
  }
};
const apply = async (pool: pg.Pool) => {
  const client = await pool.connect();
  try {
    return await applyPayoutModesBackfill(client);
  } finally {
    client.release();
  }
};

const INDEX = "payout_one_open_per_seller_uidx";
/**
 * The database as it is before the backfill has run: migration 0429 builds the index only where no
 * seller has two open payouts, and these tests start from sellers that do.
 */
const beforeBackfill = async (pool: pg.Pool) => {
  await runMigrationsPerTransaction(pool);
  await pool.query(`drop index if exists ${INDEX}`);
};
const hasIndex = async (pool: pg.Pool) =>
  (await pool.query("select 1 from pg_indexes where indexname = $1", [INDEX])).rows.length > 0;

describe.skipIf(!migrationUrl)("the open-payout backfill", { timeout: 240_000 }, () => {
  it("lists exactly what it then does, leaves what cannot be done, and finds nothing left", async () => {
    await withTemporaryDatabase(async (pool) => {
      await beforeBackfill(pool);
      // Seller 1: two open payouts that combine, both with a bill nobody sent, and a refund line
      // for the same payment on both (the one-line-per-payment rule means they are added together).
      const one = await seller(pool);
      const keep = await openPayout(pool, one, { net: "100.00" });
      const close = await openPayout(pool, one, { net: "35.00" });
      const paid = await payment(pool, one);
      await line(pool, keep, "adjustment", "100.00", null, one);
      await line(pool, close, "adjustment", "40.00", null, one);
      await line(pool, keep, "refund", "-10.00", paid, one, 1000);
      await line(pool, close, "refund", "-5.00", paid, one, 500);
      const keepBill = await bill(pool, keep, "pending");
      const closeBill = await bill(pool, close, "parked", 3500);

      // Seller 2: one open payout whose bill is parked and no longer matches what it nets.
      const two = await seller(pool);
      const moved = await openPayout(pool, two, { net: "60.00" });
      await line(pool, moved, "adjustment", "60.00", null, two);
      const movedBill = await bill(pool, moved, "parked", 5000);

      // Seller 3: one open payout with no bill yet (made after bills moved to the exit).
      const three = await seller(pool);
      const unbilled = await openPayout(pool, three, { net: "20.00" });

      // Seller 4: one open payout whose bill was already sent, and a second open payout. Neither
      // is combined (its lines would stop matching the sent bill), and its bill is left.
      const four = await seller(pool);
      const sent = await openPayout(pool, four, { net: "80.00" });
      const second = await openPayout(pool, four, { net: "8.00" });
      const sentBill = await bill(pool, sent, "issued", 8000);

      const dry = await report(pool);
      expect(dry.combine.sellers).toEqual([
        {
          legalEntityId: one.id,
          keepPayoutId: keep,
          keptNetMinor: 10000,
          newNetMinor: 13500,
          closing: [
            {
              payoutId: close,
              netMinor: 3500,
              lines: expect.arrayContaining([
                expect.objectContaining({ kind: "adjustment", amountMinor: 4000 }),
                expect.objectContaining({ kind: "refund", amountMinor: -500 }),
              ]),
            },
          ],
        },
      ]);
      const byDocument = new Map(dry.combine.booksBills.map((b) => [b.documentId, b]));
      expect([...byDocument.keys()].sort()).toEqual([keepBill, closeBill, movedBill].sort());
      // Each cancelled bill says where its payout is billed again, or that it is closed.
      expect(byDocument.get(keepBill)).toMatchObject({
        payoutId: keep,
        rebilledAs: `LAX-BID-BILL-${keep}-2`,
        closedInto: null,
        figuresMoved: false,
      });
      expect(byDocument.get(closeBill)).toMatchObject({
        payoutId: close,
        rebilledAs: null,
        closedInto: keep,
      });
      expect(byDocument.get(movedBill)).toMatchObject({
        payoutId: moved,
        rebilledAs: `LAX-BID-BILL-${moved}-2`,
        figuresMoved: true,
        billMinor: 5000,
        payoutNetMinor: 6000,
      });
      expect(dry.leftWithSentBill.map((b) => [b.documentId, b.payoutId, b.state])).toEqual([
        [sentBill, sent, "issued"],
      ]);
      expect(dry.leftOpenSellers).toEqual([four.id]);
      expect(dry.openIndex).toEqual({ state: "blocked", sellers: 1 });
      // A dry run changes nothing.
      expect((await pool.query("select status from payout where id = $1", [close])).rows).toEqual([
        { status: "scheduled" },
      ]);

      const done = await apply(pool);
      expect(done.combined).toEqual(dry.combine.sellers);
      expect(done.voided).toEqual(dry.combine.booksBills);
      expect(done.openIndex).toEqual({ state: "blocked", sellers: 1 });
      // Every open payout that was or will be billed at its exit: seller 1's kept payout (its bill
      // was cancelled), seller 2's, seller 3's and seller 4's second payout (no bill yet). Not seller 4's first, whose bill stands.
      expect(done.payoutsBilledAtExit).toBe(4);

      const payouts = await pool.query<{
        id: string;
        status: string;
        gross: string;
        net: string;
        bill_version: number;
        bill_at_creation: boolean;
        closed_note: string | null;
      }>(
        `select id, status, gross_amount::text as gross, net_amount::text as net, bill_version,
                bill_at_creation, closed_note from payout where legal_entity_id = any($1)`,
        [[one.id, two.id, three.id, four.id]],
      );
      const byId = new Map(payouts.rows.map((r) => [r.id, r]));
      // Combined: the staying payout holds both, the closed one is void with nothing on it.
      expect(byId.get(keep)).toMatchObject({
        status: "scheduled",
        gross: "135.00",
        net: "135.00",
        bill_version: 2,
        bill_at_creation: false,
      });
      expect(byId.get(close)).toMatchObject({ status: "void", gross: "0.00", net: "0.00" });
      expect(byId.get(close)?.closed_note).toContain(keep);
      const lines = await pool.query<{ kind: string; amount: string; refund: string | null }>(
        `select kind, amount::text as amount, buyer_refund_pence::text as refund
           from payout_line where payout_id = $1 order by kind`,
        [keep],
      );
      // The two refund lines for one payment are one line of both, answering for both refunds.
      expect(lines.rows).toEqual([
        { kind: "adjustment", amount: "100.00", refund: null },
        { kind: "adjustment", amount: "40.00", refund: null },
        { kind: "refund", amount: "-15.00", refund: "1500" },
      ]);
      expect(
        (await pool.query("select 1 from payout_line where payout_id = $1", [close])).rows,
      ).toEqual([]);
      // The payout whose bill moved is billed again as version 2; the one with no bill is billed
      // at its exit, dated then, and keeps version 1; the one with a sent bill is untouched.
      expect(byId.get(moved)).toMatchObject({ bill_version: 2, bill_at_creation: false });
      expect(byId.get(unbilled)).toMatchObject({ bill_version: 1, bill_at_creation: false });
      expect(byId.get(sent)).toMatchObject({
        status: "scheduled",
        bill_version: 1,
        bill_at_creation: true,
      });
      expect(byId.get(second)).toMatchObject({ status: "scheduled" });
      // The bills nobody sent are cancelled, as the books' own cancel leaves them, with a history row.
      const documents = await pool.query<{
        id: string;
        state: string;
        review_lookup: string | null;
      }>("select id, state, review_lookup from accounting_document where id = any($1)", [
        [keepBill, closeBill, movedBill, sentBill],
      ]);
      expect(Object.fromEntries(documents.rows.map((d) => [d.id, d.state]))).toEqual({
        [keepBill]: "cancelled",
        [closeBill]: "cancelled",
        [movedBill]: "cancelled",
        [sentBill]: "issued",
      });
      expect(documents.rows.find((d) => d.id === closeBill)?.review_lookup).toBeNull();
      const history = await pool.query(
        `select document_id, from_state, to_state, detail->>'by' as by
           from accounting_document_event where action = 'cancel' order by document_id`,
      );
      expect(history.rows).toHaveLength(3);
      expect(history.rows.map((r) => r.by)).toEqual([
        "payout_modes_backfill",
        "payout_modes_backfill",
        "payout_modes_backfill",
      ]);
      // Seller 4 still has two open payouts, so the index waits.
      expect(await hasIndex(pool)).toBe(false);

      // Again: nothing left to combine or cancel, and the same payouts are not touched twice.
      const again = await report(pool);
      expect(again.combine.sellers).toEqual([]);
      expect(again.combine.booksBills).toEqual([]);
      const second2 = await apply(pool);
      expect(second2.combined).toEqual([]);
      expect(second2.voided).toEqual([]);
      expect(second2.payoutsBilledAtExit).toBe(0);
      expect(
        (await pool.query("select bill_version from payout where id = $1", [keep])).rows,
      ).toEqual([{ bill_version: 2 }]);
    });
  });

  it("cancels a payout's bills only when every one of them can be, and otherwise keeps them all", async () => {
    await withTemporaryDatabase(async (pool) => {
      await beforeBackfill(pool);
      const who = await seller(pool);
      const mixed = await openPayout(pool, who, { net: "50.00" });
      const reference = `LAX-BID-BILL-${mixed}`;
      const insert = (state: string, mode: string, extra: string) =>
        pool.query(
          `insert into accounting_document (product, legal_entity, kind, lax_reference, source_event_ref,
                  payload, net_pence, vat_pence, gross_pence, state, target_provider, target_mode ${extra.split("|")[0]})
           values ('bid', 'london_auction_xchange', 'bill', $1, $2, '{}'::jsonb, 5000, 0, 5000, $3,
                   'books', $4 ${extra.split("|")[1]}) returning id`,
          [reference, `domain_event:${randomUUID()}`, state, mode],
        );
      // The same payout's bill for two books: one never sent, one already sent.
      const unsent = ((await insert("pending", "dry_run", "|")).rows[0] as { id: string }).id;
      const sentRow = (
        await insert(
          "issued",
          "live",
          ", provider, provider_id, provider_number, attempts|, 'books', 'zb-2', 'B-2', 1",
        )
      ).rows[0] as { id: string };

      const dry = await report(pool);
      expect(dry.combine.booksBills).toEqual([]);
      expect(dry.leftWithSentBill.map((b) => b.documentId).sort()).toEqual(
        [unsent, sentRow.id].sort(),
      );
      const done = await apply(pool);
      expect(done.voided).toEqual([]);
      const states = await pool.query<{ state: string }>(
        "select state from accounting_document where id = any($1) order by state",
        [[unsent, sentRow.id]],
      );
      expect(states.rows.map((r) => r.state)).toEqual(["issued", "pending"]);
      expect(
        (
          await pool.query("select bill_version, bill_at_creation from payout where id = $1", [
            mixed,
          ])
        ).rows[0],
      ).toEqual({ bill_version: 1, bill_at_creation: true });
    });
  });

  it("builds the one-open-payout index once no seller has two, and then refuses a second", async () => {
    await withTemporaryDatabase(async (pool) => {
      await beforeBackfill(pool);
      const who = await seller(pool);
      await openPayout(pool, who, { net: "10.00" });
      await openPayout(pool, who, { net: "20.00" });
      const dry = await report(pool);
      expect(dry.openIndex).toEqual({ state: "would_create" });
      expect(await hasIndex(pool)).toBe(false);
      const done = await apply(pool);
      expect(done.openIndex).toEqual({ state: "exists" });
      expect(await hasIndex(pool)).toBe(true);
      expect((await report(pool)).openIndex).toEqual({ state: "exists" });
      // A seller has one open payout; paid and void ones are not counted.
      await expect(openPayout(pool, who)).rejects.toThrow(/payout_one_open_per_seller_uidx/);
      await pool.query(
        "update payout set status = 'in_transit', frozen_at = now() where legal_entity_id = $1 and status = 'scheduled'",
        [who.id],
      );
      await openPayout(pool, who);
    });
  });

  it("leaves a seller's open payouts alone when one was attempted, and says the index waits", async () => {
    await withTemporaryDatabase(async (pool) => {
      await beforeBackfill(pool);
      const who = await seller(pool);
      await openPayout(pool, who, { failureReason: "stripe_transfer_failed: declined" });
      await openPayout(pool, who, { net: "30.00" });
      const dry = await report(pool);
      expect(dry.combine.sellers).toEqual([]);
      expect(dry.leftOpenSellers).toEqual([who.id]);
      expect((await apply(pool)).openIndex).toEqual({ state: "blocked", sellers: 1 });
      expect(await hasIndex(pool)).toBe(false);
    });
  });

  it("joins the lines held for a seller into the payout kept, adding to the one it has, and works its figures", async () => {
    await withTemporaryDatabase(async (pool) => {
      await beforeBackfill(pool);
      const who = await seller(pool);
      const keep = await openPayout(pool, who, { net: "100.00" });
      await openPayout(pool, who, { net: "35.00" });
      const refunded = await payment(pool, who);
      const disputed = await payment(pool, who);
      await line(pool, keep, "adjustment", "100.00", null, who);
      await line(pool, keep, "refund", "-10.00", refunded, who, 1000);
      await heldLine(pool, who, "refund", "-5.00", refunded, 500);
      await heldLine(pool, who, "dispute", "-20.00", disputed);
      await apply(pool);
      const { rows } = await pool.query<{ kind: string; amount: string; pence: string | null }>(
        `select kind, amount::text, buyer_refund_pence::text as pence from payout_line
          where payout_id = $1 order by kind`,
        [keep],
      );
      expect(rows).toEqual([
        { kind: "adjustment", amount: "100.00", pence: null },
        { kind: "dispute", amount: "-20.00", pence: null },
        { kind: "refund", amount: "-15.00", pence: "1500" },
      ]);
      expect(
        (await pool.query("select 1 from payout_line where held_legal_entity_id = $1", [who.id]))
          .rows,
      ).toEqual([]);
      const { rows: totals } = await pool.query(
        "select gross_amount::text as gross, net_amount::text as net from payout where id = $1",
        [keep],
      );
      // The two payouts' own 100 and 35, less the 25 held (which carry no commission).
      expect(totals[0]).toEqual({ gross: "110.00", net: "110.00" });
    });
  });

  it("billed again, a payout's second bill has its own reference so the cancelled one stays taken", async () => {
    await withTemporaryDatabase(async (pool) => {
      await beforeBackfill(pool);
      const who = await seller(pool);
      const payoutId = await openPayout(pool, who);
      await bill(pool, payoutId, "pending");
      await apply(pool);
      const { rows } = await pool.query<{ version: number }>(
        "select bill_version as version from payout where id = $1",
        [payoutId],
      );
      expect(rows[0]?.version).toBe(2);
      // The registry holds one document per reference: the second bill can be registered.
      await bill(pool, payoutId, "pending", 10000, `LAX-BID-BILL-${payoutId}-2`);
      await expect(bill(pool, payoutId, "pending")).rejects.toThrow(
        /accounting_document_reference/,
      );
    });
  });
});
