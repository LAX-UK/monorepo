import { randomUUID } from "node:crypto";
import {
  type AccountingDocument,
  type Result,
  buildContact,
  buildCreditNoteFor,
  buildInvoice,
} from "@auction/accounting-domain";
import { closeDb, createDb } from "@auction/db";
import {
  DrizzleDirectBankRefundRepository,
  DrizzleTransactionRunner,
  DrizzleUserRepository,
  createAccountingRepositories,
} from "@auction/persistence/repositories";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DirectBankRefundService } from "./direct-bank-refund.service.js";

const OWNER_URL = process.env.DATABASE_URL;
const API_URL = process.env.DATABASE_URL_API;
const HAS_DB = Boolean(OWNER_URL);

function must<T, C extends string>(result: Result<T, C>): T {
  if (!result.ok) throw new Error(`${result.refusal.code}: ${result.refusal.message}`);
  return result.value;
}

describe.skipIf(!HAS_DB)("bank refunds against the database", { timeout: 60_000 }, () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const owner = createDb(OWNER_URL!);
  // As api_app when it is configured, so the grants and triggers are the ones the API meets.
  const api = createDb(API_URL || (OWNER_URL as string));
  const run = randomUUID().slice(0, 8);
  const anna = `bankref-anna-${run}`;
  const ben = `bankref-ben-${run}`;
  const entity = randomUUID();
  const actor = (userId: string) => ({ userId, role: "staff", staffRoles: ["finance"] }) as never;
  const repo = new DrizzleDirectBankRefundRepository(api);
  const service = new DirectBankRefundService({
    refunds: repo,
    transactions: new DrizzleTransactionRunner(api),
    users: new DrizzleUserRepository(api),
  });
  const accounting = createAccountingRepositories(owner, { now: () => new Date() });

  /** A credited £100 Bid invoice, its payment, and a payment whose sending account is on record. */
  async function world(withSource = true) {
    const invoiceId = randomUUID();
    const contact = must(
      buildContact({ product: "bid", sourceId: randomUUID(), name: "Buyer", email: null }),
    );
    const invoice = must(
      buildInvoice({
        product: "bid",
        sourceId: invoiceId,
        contactReference: contact.reference,
        issuedOn: "2031-03-01",
        dueOn: "2031-03-15",
        lines: [
          {
            description: "Hammer price",
            quantity: 1,
            unitNetPence: 10_000,
            treatment: "margin_scheme",
            role: "goods",
          },
        ],
      }),
    );
    if (invoice.kind !== "invoice") throw new Error("not an invoice");
    const creditNote = must(
      buildCreditNoteFor(invoice, {
        sourceId: randomUUID(),
        issuedOn: "2031-03-05",
        buckets: {
          paidGoodsPence: invoice.totals.grossPence,
          paidDeliveryPence: 0,
          refundedGoodsPence: 0,
          refundedDeliveryPence: 0,
        },
        request: { goodsPence: 10_000, deliveryPence: 0 },
        priorCredits: [],
      }),
    );
    const register = async (document: AccountingDocument) =>
      must(await accounting.registry.register({ document, sourceEventRef: `evt-${randomUUID()}` }))
        .stored;
    await register(contact);
    await register(invoice);
    const note = await register(creditNote);
    await owner.execute(sql`
      update accounting_document
         set state = 'issued', provider = 'books', attempts = 1, lease_token = null,
             lease_expires_at = null, provider_id = ${`bk-${randomUUID()}`}, provider_number = 'X'
       where id = ${note.id}`);
    const lotId = randomUUID();
    const paymentId = randomUUID();
    await owner.execute(sql`
      insert into lot (id, seller_legal_entity_id, title, auction_type, starting_price,
         current_price, start_time, end_time, status, winner_id, buyer_legal_entity_id)
      values (${lotId}, ${entity}, ${`Bank refund lot ${lotId.slice(0, 6)}`}, 'english', 100, 100,
         now() - interval '40 days', now() - interval '20 days', 'ended', ${anna}, ${entity})`);
    await owner.execute(sql`
      insert into bid_invoice (id, lot_id, buyer_legal_entity_id, seller_legal_entity_id,
         total_pence, raised_at, due_at)
      values (${invoiceId}, ${lotId}, ${entity}, ${entity}, 10000, now(), now())`);
    await owner.execute(sql`
      insert into payment (id, lot_id, invoice_id, buyer_id, buyer_legal_entity_id,
         seller_legal_entity_id, amount, platform_fee, status)
      values (${paymentId}, ${lotId}, ${invoiceId}, ${anna}, ${entity}, ${entity}, 100.00, 0,
         'cancelled'::payment_status)`);
    if (withSource) {
      await service.recordBankSource(actor(anna), paymentId, {
        sortCode: "11-22-33",
        accountNumber: "12345678",
      });
    }
    return { paymentId, noteId: note.id };
  }

  const ask = (w: Awaited<ReturnType<typeof world>>, amountPence: number, who = anna) =>
    service.request(
      actor(who),
      {
        paymentId: w.paymentId,
        creditNoteDocumentId: w.noteId,
        amountPence,
        reason: "Buyer paid after the invoice was cancelled.",
      },
      `key-${randomUUID()}`,
    );

  beforeAll(async () => {
    // Documents registered now are aimed at the books' dry run, as in the other accounting files.
    await owner.execute(sql`
      insert into accounting_source_setting (product, xero_mode, books_mode) values
        ('bid', 'off', 'dry_run'), ('shop', 'off', 'off'), ('lax_art', 'off', 'off')
      on conflict (product) do update
        set xero_mode = excluded.xero_mode, books_mode = excluded.books_mode`);
    const now = new Date();
    for (const id of [anna, ben]) {
      await owner.execute(sql`
        insert into "user" (id, name, email, email_verified, created_at, updated_at)
        values (${id}, ${id}, ${`${id}@integration.test`}, true, ${now}, ${now})`);
    }
    await owner.execute(sql`
      insert into legal_entity (id, display_name, kind, subkind, created_by_user_id, status)
      values (${entity}, 'Bank refund entity', 'individual', 'private_collector', ${anna}, 'approved')`);
  });

  afterAll(async () => {
    await owner.execute(sql`
      update accounting_source_setting
         set xero_mode = case product when 'bid' then 'live' else 'off' end, books_mode = 'off'`);
    await closeDb(owner);
    await closeDb(api);
  });

  it("goes request, approve by someone else, record, with the audit trail of every step", async () => {
    const w = await world();
    const eligible = await service.eligible(w.paymentId);
    expect(eligible.destination).toEqual({ sortCode: "112233", accountLast4: "5678" });
    expect(eligible.creditNotes[0]).toMatchObject({ requestable: true, grossPence: 10_000 });

    const refund = await ask(w, 6_000);
    expect(refund.destination).toEqual({ sortCode: "112233", accountLast4: "5678" });
    await service.approve(actor(ben), refund.id).then((r) => expect(r.status).toBe("approved"));
    const recorded = await service.record(actor(anna), refund.id, { paidOn: "2026-12-23" });
    expect(recorded).toMatchObject({ status: "recorded", paidOn: "2026-12-23" });

    const detail = await service.get(actor(ben), refund.id);
    expect(detail.audit.map((a) => a.action)).toEqual([
      "requested",
      "approved",
      "recorded_in_books",
    ]);
  });

  it("refuses the requester's own approval in the service, keeps it in the trail, and the table refuses it too", async () => {
    const w = await world();
    const refund = await ask(w, 5_000);
    await expect(service.approve(actor(anna), refund.id)).rejects.toMatchObject({
      code: "approver_is_requester",
    });
    const detail = await service.get(actor(anna), refund.id);
    expect(detail.status).toBe("requested");
    expect(detail.audit.map((a) => a.action)).toEqual(["requested", "refused"]);
    // Past the service: the same person written as approver by a direct update is refused by the CHECK.
    await expect(
      api.execute(sql`
        update direct_bank_refund
           set status = 'approved', approved_by = ${anna}, approved_at = now()
         where id = ${refund.id}`),
    ).rejects.toThrow();
    expect((await service.get(actor(anna), refund.id)).status).toBe("requested");
  });

  it("holds the destination: a refund cannot name another account than the one on record", async () => {
    const w = await world();
    const refund = await ask(w, 1_000);
    await expect(
      api.execute(sql`
        update direct_bank_refund set sort_code = '999999' where id = ${refund.id}`),
    ).rejects.toThrow();
    const other = await world();
    await expect(
      owner.execute(sql`
        insert into direct_bank_refund (idempotency_key, payment_id, bank_source_id, sort_code,
          account_last4, credit_note_document_id, credit_note_reference, amount_pence, reason,
          requested_by)
        select ${`k-${randomUUID()}`}, ${other.paymentId}, s.id, '999999', s.account_last4,
               ${other.noteId}, 'LAX-BID-CN-X', 100, 'A long enough reason', ${anna}
          from payment_bank_source s where s.payment_id = ${other.paymentId}`),
    ).rejects.toThrow();
  });

  it("refuses a refund with no sending account on record, and more than the credit note has", async () => {
    const without = await world(false);
    await expect(ask(without, 1_000)).rejects.toMatchObject({ code: "source_account_missing" });
    const w = await world();
    await expect(ask(w, 10_001)).rejects.toMatchObject({ code: "exceeds_refundable" });
  });

  it("answers a repeated request with the same refund", async () => {
    const w = await world();
    const key = `key-${randomUUID()}`;
    const body = {
      paymentId: w.paymentId,
      creditNoteDocumentId: w.noteId,
      amountPence: 2_000,
      reason: "Buyer paid after the invoice was cancelled.",
    };
    const first = await service.request(actor(anna), body, key);
    const again = await service.request(actor(anna), body, key);
    expect(again.id).toBe(first.id);
  });

  it("serialises two approvals through the credit note's lock, once each, and the audit shows one approval", async () => {
    const w = await world();
    const refund = await ask(w, 7_000);
    const results = await Promise.allSettled([
      service.approve(actor(ben), refund.id),
      service.approve(actor(ben), refund.id),
    ]);
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
    const detail = await service.get(actor(ben), refund.id);
    expect(detail.status).toBe("approved");
    expect(detail.audit.filter((a) => a.action === "approved")).toHaveLength(1);
  });

  it("records once when two recordings race", async () => {
    const w = await world();
    const refund = await ask(w, 3_000);
    await service.approve(actor(ben), refund.id);
    await Promise.all([
      service.record(actor(ben), refund.id, { paidOn: "2026-12-23" }),
      service.record(actor(ben), refund.id, { paidOn: "2026-12-23" }),
    ]);
    const detail = await service.get(actor(ben), refund.id);
    expect(detail.audit.filter((a) => a.action === "recorded_in_books")).toHaveLength(1);
  });

  it("refuses one credit note's second refund (the table allows one per credit note)", async () => {
    const w = await world();
    await ask(w, 1_000);
    await expect(ask(w, 1_000)).rejects.toMatchObject({ code: "refund_exists_for_credit_note" });
  });

  it("never lets the audit trail be changed", async () => {
    const w = await world();
    const refund = await ask(w, 1_000);
    await expect(
      api.execute(
        sql`update direct_bank_refund_audit set actor_id = ${ben} where refund_id = ${refund.id}`,
      ),
    ).rejects.toThrow();
    await expect(
      api.execute(sql`delete from direct_bank_refund_audit where refund_id = ${refund.id}`),
    ).rejects.toThrow();
  });
});
