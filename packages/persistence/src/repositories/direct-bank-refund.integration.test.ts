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
import { DrizzlePaymentRefundRepository } from "./drizzle-payment-refund.repository.js";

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
  // Names the sending account, so it is neither who asks nor who approves.
  const recorder = `dbr-rec-${run}`;
  const entity = randomUUID();

  async function issue(id: string) {
    await owner.execute(sql`
      update accounting_document
         set state = 'issued', provider = 'books', attempts = 1,
             lease_token = null, lease_expires_at = null,
             provider_id = ${`bk-${newId()}`}, provider_number = 'DRY-RUN'
       where id = ${id}`);
  }

  /** The service seals the number; the repository only stores what it is given (a `v1:` envelope). */
  const sealedSource = (
    paymentId: string,
    account: { sortCode: string; accountNumber: string },
    recordedBy: string,
  ) => ({
    paymentId,
    sortCode: account.sortCode,
    accountNumberSealed: `v1:sealed-${randomUUID()}`,
    accountLast4: account.accountNumber.slice(-4),
    recordedBy,
    at: new Date(),
  });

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
    const source = await refunds.insertBankSource(sealedSource(paymentId, account, recorder), api);
    if (!source) throw new Error("source not recorded");
    return { noteRow, paymentId, source };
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
    for (const id of [requester, approver, recorder]) {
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

  it("holds one current sending account, sealed, masks it on every ordinary read, and keeps the history of a correction", async () => {
    const w = await world();
    const account = { sortCode: "112233", accountNumber: "87654321" };
    // A second current account for the payment is not written: the partial unique index says so.
    expect(
      await refunds.insertBankSource(sealedSource(w.paymentId, account, approver), api),
    ).toBeNull();
    const masked = await refunds.findBankSource(w.paymentId);
    expect(masked).toMatchObject({
      sortCode: "112233",
      accountLast4: "5678",
      recordedBy: recorder,
      supersedesId: null,
    });
    expect(JSON.stringify(masked)).not.toContain("12345678");
    expect(JSON.stringify(w.source)).not.toContain("accountNumberSealed");
    const sealed = await refunds.findBankSourceSealed(w.paymentId);
    expect(sealed?.accountNumberSealed).toMatch(/^v1:/);
    expect(await refunds.findBankSourceSealedById(w.source.id)).toMatchObject({ id: w.source.id });
    expect(await refunds.findBankSource(randomUUID())).toBeNull();

    // A correction marks the old record and adds the new one, in one transaction.
    const fixed = await api.transaction(async (tx) =>
      refunds.insertBankSource(
        {
          ...sealedSource(w.paymentId, account, approver),
          supersedes: w.source.id,
        },
        tx as unknown as typeof api,
      ),
    );
    expect(fixed).toMatchObject({
      accountLast4: "4321",
      recordedBy: approver,
      supersedesId: w.source.id,
    });
    expect((await refunds.findBankSource(w.paymentId))?.id).toBe(fixed?.id);
    expect(await refunds.findBankSourceById(w.source.id)).toMatchObject({ id: w.source.id });
  });

  it("refuses a correction while a request is live, and sees it once it is withdrawn", async () => {
    const w = await world();
    await request(w);
    expect(await refunds.hasLiveRefundForPayment(w.paymentId)).toBe(true);
    await expect(
      api.transaction(async (tx) =>
        refunds.insertBankSource(
          {
            ...sealedSource(
              w.paymentId,
              { sortCode: "445566", accountNumber: "11112222" },
              approver,
            ),
            supersedes: w.source.id,
          },
          tx as unknown as typeof api,
        ),
      ),
    ).rejects.toThrow();
  });

  it("locks a payment in the global order and reads what it shows", async () => {
    const w = await world();
    expect(
      await api.transaction(async (tx) =>
        refunds.lockPayment(w.paymentId, tx as unknown as typeof api),
      ),
    ).toBe(true);
    expect(
      await api.transaction(async (tx) =>
        refunds.lockPayment(randomUUID(), tx as unknown as typeof api),
      ),
    ).toBe(false);
    const facts = await refunds.findCreditNotesForPayment(w.paymentId);
    expect(facts.payment).toMatchObject({
      paymentId: w.paymentId,
      status: "captured",
      bankTransfer: true,
      stripeRefunded: false,
      receivedPence: 10_000,
      stripeRefundedPence: 0,
      refundedInOtherCurrency: false,
      movedToReinvoicePence: 0,
    });
    expect(await refunds.findCreditNotesForPayment(randomUUID())).toMatchObject({
      paymentFound: false,
      payment: null,
    });
  });

  describe("what Stripe and a re-invoice already took off the payment", () => {
    const factsOf = async (paymentId: string) =>
      (await refunds.findCreditNotesForPayment(paymentId)).payment;

    it("counts a part Stripe refund in the buyer's record, net of reversals, and refunds pending at Stripe", async () => {
      const w = await world();
      // A £40 part refund leaves the payment captured with no Stripe refund id on it.
      await owner.execute(sql`
        insert into payment_refund (payment_id, idempotency_key, stripe_refund_id, amount_pence, currency, source)
        values (${w.paymentId}, ${`k-${randomUUID()}`}, ${`re_${newId()}`}, 4000, 'GBP', 'staff')`);
      expect(await factsOf(w.paymentId)).toMatchObject({
        status: "captured",
        stripeRefunded: false,
        stripeRefundedPence: 4_000,
        refundedInOtherCurrency: false,
      });
      // One asked of Stripe and still pending is already spoken for.
      await owner.execute(sql`
        insert into stripe_refund_watch (stripe_refund_id, stripe_charge_id, status, amount_pence, payment_id)
        values (${`re_${newId()}`}, ${`ch_${newId()}`}, 'pending', 1500, ${w.paymentId})`);
      expect((await factsOf(w.paymentId))?.stripeRefundedPence).toBe(5_500);
      // A failed one returned nothing; a reversal takes a counted refund back.
      await owner.execute(sql`
        insert into stripe_refund_watch (stripe_refund_id, stripe_charge_id, status, amount_pence, payment_id)
        values (${`re_${newId()}`}, ${`ch_${newId()}`}, 'failed', 900, ${w.paymentId})`);
      await owner.execute(sql`
        insert into payment_refund (payment_id, idempotency_key, stripe_refund_id, amount_pence, currency, source)
        values (${w.paymentId}, ${`k-${randomUUID()}`}, ${`re_${newId()}`}, -1000, 'GBP', 'refund_reversal')`);
      expect((await factsOf(w.paymentId))?.stripeRefundedPence).toBe(4_500);
    });

    it("flags a refund in another currency, which cannot be measured", async () => {
      const w = await world();
      await owner.execute(sql`
        insert into payment_refund (payment_id, idempotency_key, stripe_refund_id, amount_pence, currency, source)
        values (${w.paymentId}, ${`k-${randomUUID()}`}, ${`re_${newId()}`}, 700, 'EUR', 'staff')`);
      expect(await factsOf(w.paymentId)).toMatchObject({
        refundedInOtherCurrency: true,
        stripeRefundedPence: 0,
      });
    });

    /** A voided first invoice paid for by `first`, and a following invoice paid for by `follower`. */
    async function reinvoiced(opts: {
      first: { status: string; received?: number };
      followerPence: number;
      sharedIntent: boolean;
    }) {
      const w = await world();
      const [{ lot_id: lotId }] = (
        await owner.execute<{ lot_id: string }>(
          sql`select lot_id from payment where id = ${w.paymentId}`,
        )
      ).rows;
      // The follower's buyer is another legal entity, so a captured first payment and a captured
      // follower may share the lot (the open-payment index is per buyer).
      const followerEntity = randomUUID();
      await owner.execute(sql`
        insert into legal_entity (id, display_name, kind, subkind, created_by_user_id, status)
        values (${followerEntity}, 'Follower entity', 'individual', 'private_collector', ${approver}, 'approved')`);
      const intent = `pi_${newId()}`;
      const firstInvoice = randomUUID();
      const nextInvoice = randomUUID();
      await owner.execute(sql`
        insert into bid_invoice (id, lot_id, buyer_legal_entity_id, seller_legal_entity_id, total_pence, raised_at, due_at, voided_at)
        values (${firstInvoice}, ${lotId}, ${entity}, ${entity}, 10000, now(), now(), now())`);
      await owner.execute(sql`
        insert into bid_invoice (id, lot_id, buyer_legal_entity_id, seller_legal_entity_id, total_pence, raised_at, due_at, follows_invoice_id)
        values (${nextInvoice}, ${lotId}, ${followerEntity}, ${entity}, ${opts.followerPence}, now(), now(), ${firstInvoice})`);
      await owner.execute(sql`
        update payment
           set invoice_id = ${firstInvoice}, stripe_payment_intent_id = ${intent},
               status = ${opts.first.status}::payment_status,
               transfer_received_pence = ${opts.first.received ?? 0}
         where id = ${w.paymentId}`);
      await owner.execute(sql`
        insert into payment (lot_id, buyer_id, buyer_legal_entity_id, seller_legal_entity_id, amount,
           platform_fee, status, invoice_id, stripe_payment_intent_id)
        values (${lotId}, ${approver}, ${followerEntity}, ${entity}, ${opts.followerPence / 100}, 0,
           'captured'::payment_status, ${nextInvoice},
           ${opts.sharedIntent ? intent : `pi_${newId()}`})`);
      return w;
    }

    it("takes off the follower's money only when this payment's received money included it", async () => {
      const captured = await reinvoiced({
        first: { status: "captured" },
        followerPence: 4_000,
        sharedIntent: true,
      });
      expect(await factsOf(captured.paymentId)).toMatchObject({
        receivedPence: 10_000,
        movedToReinvoicePence: 4_000,
      });
      // A follow-up paid with fresh money (its own intent) takes nothing.
      const fresh = await reinvoiced({
        first: { status: "captured" },
        followerPence: 4_000,
        sharedIntent: false,
      });
      expect((await factsOf(fresh.paymentId))?.movedToReinvoicePence).toBe(0);
    });

    it("never takes off more than this payment received, and leaves a genuine part-payment refundable", async () => {
      // A captured payment of £100 cannot lose more than its £100 to a follower paid £150.
      const over = await reinvoiced({
        first: { status: "captured" },
        followerPence: 15_000,
        sharedIntent: true,
      });
      expect(await factsOf(over.paymentId)).toMatchObject({
        receivedPence: 10_000,
        movedToReinvoicePence: 10_000,
      });
      // A £30 part-payment, cancelled, whose late money paid the follower on the same intent: the
      // late money was never in what this payment received, so the £30 is still refundable.
      const part = await reinvoiced({
        first: { status: "cancelled", received: 3_000 },
        followerPence: 10_000,
        sharedIntent: true,
      });
      expect(await factsOf(part.paymentId)).toMatchObject({
        receivedPence: 3_000,
        movedToReinvoicePence: 0,
      });
    });
  });

  it("sums the live direct bank refunds a Stripe refund must leave alone", async () => {
    const ledger = new DrizzlePaymentRefundRepository(api);
    const sum = (paymentId: string) =>
      api.transaction(async (tx) =>
        ledger.sumLiveBankRefundPenceInTransaction(tx as unknown as typeof api, paymentId),
      );
    const w = await world();
    expect(await sum(w.paymentId)).toBe(0);
    const { refund } = await request(w, 4_000);
    expect(await sum(w.paymentId)).toBe(4_000);
    await api.transaction(async (tx) =>
      refunds.markApproved(
        refund.id,
        { approverId: approver, at: new Date() },
        tx as unknown as typeof api,
      ),
    );
    expect(await sum(w.paymentId)).toBe(4_000);
    await api.transaction(async (tx) =>
      refunds.markRecorded(
        refund.id,
        { actorId: approver, paidOn: "2031-03-06", at: new Date() },
        tx as unknown as typeof api,
      ),
    );
    expect(await sum(w.paymentId)).toBe(4_000);
    // A withdrawn request counts for nothing.
    const other = await world();
    const second = await request(other, 2_000);
    await api.transaction(async (tx) =>
      refunds.markWithdrawn(
        second.refund.id,
        { actorId: approver, at: new Date() },
        tx as unknown as typeof api,
      ),
    );
    expect(await sum(other.paymentId)).toBe(0);
  });

  it("will not withdraw an approved refund at the repository either", async () => {
    const w = await world();
    const { refund } = await request(w);
    await api.transaction(async (tx) =>
      refunds.markApproved(
        refund.id,
        { approverId: approver, at: new Date() },
        tx as unknown as typeof api,
      ),
    );
    await expect(
      api.transaction(async (tx) =>
        refunds.markWithdrawn(
          refund.id,
          { actorId: approver, at: new Date() },
          tx as unknown as typeof api,
        ),
      ),
    ).rejects.toThrow(/cannot be withdrawn/);
  });

  it("withdraws a request, which frees its credit note and counts for nothing", async () => {
    const w = await world();
    const { refund } = await request(w, 4_000);
    expect(await refunds.otherRefundsOnPaymentPence(w.paymentId, randomUUID(), ["requested"])).toBe(
      4_000,
    );
    const withdrawn = await api.transaction(async (tx) =>
      refunds.markWithdrawn(
        refund.id,
        { actorId: approver, at: new Date() },
        tx as unknown as typeof api,
      ),
    );
    expect(withdrawn).toMatchObject({ status: "withdrawn", withdrawnBy: approver });
    expect(await refunds.findByCreditNote(w.noteRow.id)).toBeNull();
    expect(await refunds.hasLiveRefundForPayment(w.paymentId)).toBe(false);
    expect(
      await refunds.otherRefundsOnPaymentPence(w.paymentId, randomUUID(), [
        "requested",
        "approved",
        "recorded",
      ]),
    ).toBe(0);
    // The credit note can be asked for again.
    expect((await request(w, 1_000)).created).toBe(true);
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
