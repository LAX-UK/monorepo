import { randomUUID } from "node:crypto";
import {
  type AccountingDocument,
  type Result,
  buildContact,
  buildCreditNoteFor,
  buildInvoice,
} from "@auction/accounting-domain";
import { closeDb, createDb } from "@auction/db";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { holdAccountingTablesLock } from "../testing/accounting-tables-lock.js";
import { createAccountingRepositories } from "./accounting/create-accounting-repositories.js";
import { DrizzleDirectBankRefundRepository } from "./drizzle-direct-bank-refund.repository.js";

const OWNER_URL = process.env.DATABASE_URL;
const WORKER_URL = process.env.DATABASE_URL_WORKER;
const API_URL = process.env.DATABASE_URL_API;
const HAS_DB = Boolean(OWNER_URL);
const clock = { now: () => new Date() };

function must<T, C extends string>(result: Result<T, C>): T {
  if (!result.ok) throw new Error(`${result.refusal.code}: ${result.refusal.message}`);
  return result.value;
}
const newId = () => randomUUID().replaceAll("-", "").slice(0, 16);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A contact, a £100 invoice and the credit note that cancels it (no money back). */
function cancelledInvoice(): {
  contact: AccountingDocument;
  invoice: AccountingDocument;
  creditNote: AccountingDocument;
} {
  const contact = must(
    buildContact({ product: "bid", sourceId: newId(), name: "Fixture buyer", email: null }),
  );
  const invoice = must(
    buildInvoice({
      product: "bid",
      sourceId: newId(),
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
      sourceId: newId(),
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
  return { contact, invoice, creditNote };
}

holdAccountingTablesLock({ beforeAll, afterAll });

describe.skipIf(!HAS_DB)("direct bank refunds (integration)", { timeout: 60_000 }, () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const owner = createDb(OWNER_URL!);
  // As the roles when they are configured, so the grants are exercised too.
  const worker = createDb(WORKER_URL || (OWNER_URL as string));
  const api = createDb(API_URL || (OWNER_URL as string));
  const accounting = createAccountingRepositories(worker, clock);
  const refunds = new DrizzleDirectBankRefundRepository(api);
  const run = randomUUID().slice(0, 8);
  const requester = `dbr-req-${run}`;
  const approver = `dbr-app-${run}`;
  const entity = randomUUID();

  async function issue(id: string) {
    await owner.execute(sql`
      update accounting_document
         set state = 'issued', provider = 'books', attempts = 1,
             lease_token = null, lease_expires_at = null,
             provider_id = ${`bk-${newId()}`}, provider_number = 'DRY-RUN'
       where id = ${id}`);
  }

  /** An issued cancelling credit note of £100, and a payment with a known sending account. */
  async function world(account = { sortCode: "112233", accountNumber: "12345678" }) {
    const { contact, invoice, creditNote } = cancelledInvoice();
    const register = async (document: AccountingDocument) =>
      must(await accounting.registry.register({ document, sourceEventRef: `evt-${newId()}` }))
        .stored;
    const contactRow = await register(contact);
    await issue(contactRow.id);
    const invoiceRow = await register(invoice);
    await issue(invoiceRow.id);
    const noteRow = await register(creditNote);
    await issue(noteRow.id);
    const lotId = randomUUID();
    const paymentId = randomUUID();
    await owner.execute(sql`
      insert into lot (id, seller_legal_entity_id, title, auction_type, starting_price,
         current_price, start_time, end_time, status, winner_id, buyer_legal_entity_id)
      values (${lotId}, ${entity}, ${`Refund lot ${lotId.slice(0, 6)}`}, 'english', 100, 100,
         now() - interval '40 days', now() - interval '20 days', 'ended', ${requester}, ${entity})`);
    await owner.execute(sql`
      insert into payment (id, lot_id, buyer_id, buyer_legal_entity_id, seller_legal_entity_id,
         amount, platform_fee, status)
      values (${paymentId}, ${lotId}, ${requester}, ${entity}, ${entity}, 100.00, 0,
         'captured'::payment_status)`);
    const source = await refunds.recordBankSource({
      paymentId,
      sortCode: account.sortCode,
      accountNumber: account.accountNumber,
      recordedBy: requester,
    });
    if (source.kind !== "recorded") throw new Error("source not recorded");
    return { noteRow, paymentId, source: source.source };
  }

  async function request(w: Awaited<ReturnType<typeof world>>, amountPence = 4_000) {
    return refunds.insertRequested({
      idempotencyKey: `req-${randomUUID()}`,
      paymentId: w.paymentId,
      bankSourceId: w.source.id,
      sortCode: w.source.sortCode,
      accountLast4: w.source.accountLast4,
      creditNoteDocumentId: w.noteRow.id,
      creditNoteReference: w.noteRow.reference,
      amountPence,
      reason: "Buyer paid after the invoice was cancelled",
      requestedBy: requester,
      requestedAt: new Date(),
    });
  }

  beforeAll(async () => {
    await owner.execute(sql`
      insert into accounting_source_setting (product, xero_mode, books_mode) values
        ('bid', 'off', 'dry_run'), ('shop', 'off', 'off'), ('lax_art', 'off', 'off')
      on conflict (product) do update
        set xero_mode = excluded.xero_mode, books_mode = excluded.books_mode`);
    const now = new Date();
    for (const id of [requester, approver]) {
      await owner.execute(sql`
        insert into "user" (id, name, email, email_verified, created_at, updated_at)
        values (${id}, ${id}, ${`${id}@integration.test`}, true, ${now}, ${now})`);
    }
    await owner.execute(sql`
      insert into legal_entity (id, display_name, kind, subkind, created_by_user_id, status)
      values (${entity}, 'Refund entity', 'individual', 'private_collector', ${requester}, 'approved')`);
  });

  afterAll(async () => {
    await owner.execute(sql`
      update accounting_source_setting
         set xero_mode = case product when 'bid' then 'live' else 'off' end, books_mode = 'off'`);
    await closeDb(owner);
    await closeDb(worker);
    await closeDb(api);
  });

  it("records a payment's sending account once, never replaces it, and masks it on every ordinary read", async () => {
    const w = await world();
    const again = await refunds.recordBankSource({
      paymentId: w.paymentId,
      sortCode: "112233",
      accountNumber: "12345678",
      recordedBy: approver,
    });
    expect(again.kind).toBe("unchanged");
    const other = await refunds.recordBankSource({
      paymentId: w.paymentId,
      sortCode: "112233",
      accountNumber: "87654321",
      recordedBy: approver,
    });
    expect(other.kind).toBe("different_account_on_record");
    const masked = await refunds.findBankSource(w.paymentId);
    expect(masked).toMatchObject({ sortCode: "112233", accountLast4: "5678" });
    expect(JSON.stringify(masked)).not.toContain("12345678");
    expect(JSON.stringify(w.source)).not.toContain("12345678");
    expect((await refunds.findBankSourceWithNumber(w.paymentId))?.accountNumber).toBe("12345678");
    expect(await refunds.findBankSource(randomUUID())).toBeNull();
  });

  it("answers a repeated request with the same key by the first one, and masks the account on it", async () => {
    const w = await world();
    const first = await request(w);
    expect(first.created).toBe(true);
    const repeat = await refunds.insertRequested({
      idempotencyKey: first.refund.idempotencyKey,
      paymentId: w.paymentId,
      bankSourceId: w.source.id,
      sortCode: w.source.sortCode,
      accountLast4: w.source.accountLast4,
      creditNoteDocumentId: w.noteRow.id,
      creditNoteReference: w.noteRow.reference,
      amountPence: 4_000,
      reason: "Buyer paid after the invoice was cancelled",
      requestedBy: requester,
      requestedAt: new Date(),
    });
    expect(repeat).toMatchObject({ created: false, refund: { id: first.refund.id } });
    expect(JSON.stringify(first.refund)).not.toContain("12345678");
    expect(await refunds.findByCreditNote(w.noteRow.id)).toMatchObject({ id: first.refund.id });
  });

  it("walks request, approval and recording, with its audit, and lists newest first", async () => {
    const w = await world();
    const { refund } = await request(w);
    const at = new Date();
    await api.transaction(async (tx) => {
      await refunds.lockCreditNote(w.noteRow.id, tx);
      const held = await refunds.findByIdForUpdate(refund.id, tx);
      expect(held?.status).toBe("requested");
      expect(await refunds.othersApprovedOrRecordedPence(w.noteRow.id, refund.id, tx)).toBe(0);
      const approved = await refunds.markApproved(refund.id, { approverId: approver, at }, tx);
      expect(approved).toMatchObject({ status: "approved", approvedBy: approver });
      await refunds.appendAudit(
        {
          refundId: refund.id,
          idempotencyKey: refund.idempotencyKey,
          action: "approved",
          actorId: approver,
          detail: { endingIn: "5678" },
          occurredAt: at,
        },
        tx,
      );
    });
    await api.transaction(async (tx) => {
      const recorded = await refunds.markRecorded(
        refund.id,
        { actorId: approver, paidOn: "2031-03-06", at },
        tx,
      );
      expect(recorded).toMatchObject({ status: "recorded", paidOn: "2031-03-06", books: null });
    });
    const audit = await refunds.listAudit(refund.id);
    expect(audit.map((a) => a.action)).toEqual(["approved"]);
    const listed = await refunds.list({ status: "recorded", limit: 500 });
    expect(listed.some((r) => r.id === refund.id)).toBe(true);
  });

  it("refuses to approve the requester's own request in the database, whatever the service did", async () => {
    const w = await world();
    const { refund } = await request(w);
    await expect(
      api.transaction((tx) =>
        refunds.markApproved(refund.id, { approverId: requester, at: new Date() }, tx),
      ),
    ).rejects.toMatchObject({
      cause: { code: "23514", constraint: "direct_bank_refund_two_people_check" },
    });
    expect((await refunds.findById(refund.id))?.status).toBe("requested");
  });

  it("serialises two approvals of one request on the credit note's lock: one wins", async () => {
    const w = await world();
    const { refund } = await request(w);
    const approve = (who: string) =>
      api.transaction(async (tx) => {
        await refunds.lockCreditNote(w.noteRow.id, tx);
        const held = await refunds.findByIdForUpdate(refund.id, tx);
        if (held?.status !== "requested") return "already";
        await sleep(150);
        await refunds.markApproved(refund.id, { approverId: who, at: new Date() }, tx);
        return "approved";
      });
    const results = await Promise.all(
      [approve(approver), approve(`${approver}-2`)].map((p) => p.catch((e) => `error:${e}`)),
    );
    expect([...results].sort()).toEqual(["already", "approved"]);
  });

  it("books a recorded refund once under two concurrent workers, and the answer cannot change", async () => {
    const w = await world();
    const { refund } = await request(w);
    await api.transaction(async (tx) => {
      await refunds.markApproved(refund.id, { approverId: approver, at: new Date() }, tx);
      await refunds.markRecorded(
        refund.id,
        { actorId: approver, paidOn: "2031-03-06", at: new Date() },
        tx,
      );
    });
    const due = await accounting.directBankRefunds.listDue(["dry_run"], 500);
    expect(due.due.some((d) => d.refund.id === refund.id)).toBe(true);
    let steps = 0;
    const settle = () =>
      accounting.directBankRefunds.settleExclusively(refund.id, async () => {
        steps += 1;
        await sleep(200);
        return { outcome: "refunded", rehearsal: true };
      });
    const results = await Promise.all([settle(), settle()]);
    expect([...results].sort()).toEqual(["settled", "skipped"]);
    expect(steps).toBe(1);
    // Settled already: not run again, and no longer due.
    expect(await settle()).toBe("skipped");
    expect(steps).toBe(1);
    const after = await refunds.findById(refund.id);
    expect(after?.books).toMatchObject({ outcome: "refunded", rehearsal: true });
    const later = await accounting.directBankRefunds.listDue(["dry_run"], 500);
    expect(later.due.some((d) => d.refund.id === refund.id)).toBe(false);
    expect((await refunds.listAudit(refund.id)).map((a) => a.action)).toContain("books_refunded");
  });

  it("writes nothing when the step has no answer, and holds the credit note when the books refuse", async () => {
    const w = await world();
    const { refund } = await request(w);
    await api.transaction(async (tx) => {
      await refunds.markApproved(refund.id, { approverId: approver, at: new Date() }, tx);
      await refunds.markRecorded(
        refund.id,
        { actorId: approver, paidOn: "2031-03-06", at: new Date() },
        tx,
      );
    });
    expect(await accounting.directBankRefunds.settleExclusively(refund.id, async () => null)).toBe(
      "skipped",
    );
    expect((await refunds.findById(refund.id))?.books).toBeNull();
    expect(
      await accounting.directBankRefunds.settleExclusively(refund.id, async () => ({
        outcome: "rejected",
        rehearsal: false,
        reason: "zoho_books_credit_note_refund_differs",
      })),
    ).toBe("settled");
    const held = await owner.execute(sql`
      select state, needs_review_reason from accounting_document where id = ${w.noteRow.id}`);
    expect(held.rows[0]).toMatchObject({
      state: "needs_review",
      needs_review_reason: "accounting_direct_bank_refund_refused",
    });
    expect((await refunds.listAudit(refund.id)).map((a) => a.action)).toContain("books_rejected");
  });
});
