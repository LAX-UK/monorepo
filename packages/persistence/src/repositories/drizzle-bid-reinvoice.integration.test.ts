import { randomUUID } from "node:crypto";
import {
  type Result,
  buildContact,
  buildCreditNoteFor,
  buildInvoice,
} from "@auction/accounting-domain";
import { closeDb, createDb } from "@auction/db";
import {
  bid,
  bidIdentityDirectory,
  bidInvoice,
  bidInvoiceLine,
  buyerDefault,
  domainEvent,
  legalEntity,
  lot,
  lotFulfilment,
  lotReoffer,
  payment,
  paymentRefund,
  saleSellerTerms,
  sellerConsent,
  user,
} from "@auction/db/schema";
import { UNAPPLIED_MONEY_CLOSED_BY_CAPTURE } from "@auction/domain";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { holdAccountingTablesLock } from "../testing/accounting-tables-lock.js";
import { createAccountingRepositories } from "./accounting/create-accounting-repositories.js";
import { DrizzleAdminWorkItemsReader } from "./drizzle-admin-work-items.reader.js";
import {
  DrizzleBidReinvoiceReader,
  DrizzleBidReinvoiceRepository,
  drizzleReinvoiceReaders,
} from "./drizzle-bid-reinvoice.repository.js";
import { DrizzleLotReofferRepository } from "./drizzle-lot-reoffer.repository.js";
import { DrizzlePaymentRepository } from "./drizzle-payment.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

function must<T, C extends string>(result: Result<T, C>): T {
  if (!result.ok) throw new Error(`${result.refusal.code}: ${result.refusal.message}`);
  return result.value;
}

holdAccountingTablesLock({ beforeAll, afterAll });
const raisedAt = new Date("2026-12-22T10:00:00.000Z");
const dueAt = new Date("2026-12-30T23:59:59.999Z");

describe.skipIf(!HAS_DB)("re-invoice after a credit note (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const reader = new DrizzleBidReinvoiceReader(db);
  const accounting = createAccountingRepositories(db, { now: () => new Date() });
  /** What the capture does for the payment, as the API's does: the payment is captured and the event written. */
  const capture = vi.fn(
    async (input: {
      tx: unknown;
      paymentId: string;
      stripePaymentIntentId: string | null;
      stripeChargeId: string | null;
      actorUserId: string;
    }) => {
      const tx = input.tx as typeof db;
      await tx
        .update(payment)
        .set({
          status: "captured",
          stripePaymentIntentId: input.stripePaymentIntentId,
          stripeChargeId: input.stripeChargeId,
        })
        .where(eq(payment.id, input.paymentId));
      await tx.insert(domainEvent).values({
        aggregateType: "payment",
        aggregateId: input.paymentId,
        eventType: "payment.captured",
        producer: "packages/db",
        payload: { paymentId: input.paymentId },
        actorUserId: input.actorUserId,
        schemaVersion: 1,
      });
      return { captured: true, afterCommit: async () => {} };
    },
  );
  const repository = new DrizzleBidReinvoiceRepository(db, {
    captureInTransaction: (input) => capture(input as never),
  });

  const staffId = `ri-staff-${randomUUID()}`;
  const buyerId = `ri-buyer-${randomUUID()}`;
  const rivalId = `ri-rival-${randomUUID()}`;
  const buyerEntity = randomUUID();
  const rivalEntity = randomUUID();
  const sellerEntity = randomUUID();
  const lotIds: string[] = [];

  /** What the capture gate says of the payer: nothing is held unless a test says so. */
  const lateMoneyBlock = vi.fn(async (_payer: unknown): Promise<"hold" | "account" | null> => null);

  const run = (invoiceId: string, mode: "dry_run" | "test_org" | "live" | null = "dry_run") =>
    repository.reinvoice({
      creditedInvoiceId: invoiceId,
      actorUserId: staffId,
      reason: "The buyer paid the day after the default",
      booksMode: mode,
      raisedAt,
      dueAt,
      lateMoneyBlock,
    });

  /** A defaulted sale: ended lot with no buyer, its invoice cancelled, one issued credit note. */
  async function defaultedSale(
    options: {
      credit?: number | null;
      lotStatus?: string;
      terms?: boolean;
      paymentStatus?: "cancelled" | "pending" | "refunded" | "captured";
    } = {},
  ) {
    const lotId = randomUUID();
    lotIds.push(lotId);
    await db.insert(lot).values({
      id: lotId,
      title: `Re-invoice ${lotId.slice(0, 4)}`,
      images: [],
      auctionType: "english",
      startingPrice: "100.00",
      currentPrice: "1000.00",
      minBidIncrement: "10.00",
      startTime: new Date("2026-10-01T10:00:00Z"),
      endTime: new Date("2026-10-10T10:00:00Z"),
      status: (options.lotStatus ?? "ended") as "ended",
      sellerLegalEntityId: sellerEntity,
      winnerId: null,
      buyerLegalEntityId: null,
    });
    await db.insert(bid).values([
      { lotId, bidderId: buyerId, buyerLegalEntityId: buyerEntity, amount: "1000.00" },
      { lotId, bidderId: rivalId, buyerLegalEntityId: rivalEntity, amount: "900.00" },
    ]);
    const [invoice] = await db
      .insert(bidInvoice)
      .values({
        lotId,
        buyerLegalEntityId: buyerEntity,
        sellerLegalEntityId: sellerEntity,
        totalPence: 120_000,
        raisedAt: new Date("2026-10-11T10:00:00Z"),
        dueAt: new Date("2026-10-18T22:59:59Z"),
        pricingPolicyId: "policy-1",
        number: `INV-${lotId.slice(0, 6)}`,
        voidedAt: new Date("2026-10-20T10:00:00Z"),
      })
      .returning();
    if (!invoice) throw new Error("invoice");
    await db.insert(bidInvoiceLine).values([
      {
        invoiceId: invoice.id,
        position: 1,
        kind: "hammer",
        label: "Hammer price",
        amountPence: 100_000,
      },
      {
        invoiceId: invoice.id,
        position: 2,
        kind: "buyers_premium",
        label: "Buyer's premium",
        ratePercent: "20",
        amountPence: 20_000,
      },
    ]);
    const [paid] = await db
      .insert(payment)
      .values({
        lotId,
        buyerId,
        buyerLegalEntityId: buyerEntity,
        sellerLegalEntityId: sellerEntity,
        amount: "1200.00",
        platformFee: "0.00",
        status: options.paymentStatus ?? "cancelled",
        invoiceId: invoice.id,
      })
      .returning();
    if (!paid) throw new Error("payment");
    if (options.terms !== false) {
      await db.insert(saleSellerTerms).values({
        paymentId: paid.id,
        lotId,
        sellerLegalEntityId: sellerEntity,
        basis: "lax_owned",
        hammerPence: 100_000,
        premiumPence: 20_000,
        ruleVersion: "test-1",
      });
    }
    await db.insert(buyerDefault).values({
      lotId,
      paymentId: paid.id,
      buyerId,
      buyerLegalEntityId: buyerEntity,
      sellerLegalEntityId: sellerEntity,
      hammerPrice: "1000.00",
      wonAt: new Date("2026-10-10T10:00:00Z"),
      reason: "No payment",
      outcome: "returned_to_inventory",
      actorUserId: staffId,
    });
    await db.insert(lotFulfilment).values({ lotId, paymentId: paid.id, status: "cancelled" });
    const credit = options.credit === undefined ? 120_000 : options.credit;
    if (credit !== null) await issuedCreditNote(invoice.id, credit);
    return { lotId, invoiceId: invoice.id, paymentId: paid.id };
  }

  /**
   * An issued credit note of `grossPence` for the invoice, stored the way the books queue stores
   * it: the contact and the invoice are registered first, then the note, which is marked issued.
   */
  async function issuedCreditNote(invoiceId: string, grossPence: number) {
    const contact = must(
      buildContact({
        product: "bid",
        sourceId: buyerEntity.replaceAll("-", ""),
        name: "Re-invoice buyer",
        email: null,
      }),
    );
    const invoice = must(
      buildInvoice({
        product: "bid",
        sourceId: invoiceId.toLowerCase(),
        contactReference: contact.reference,
        issuedOn: "2026-10-11",
        dueOn: "2026-10-18",
        lines: [
          {
            description: "Hammer price",
            quantity: 1,
            unitNetPence: 120_000,
            treatment: "margin_scheme",
            role: "goods",
          },
        ],
      }),
    );
    for (const document of [contact, invoice]) {
      await accounting.registry.register({ document, sourceEventRef: `test:${randomUUID()}` });
    }
    const note = must(
      buildCreditNoteFor(invoice, {
        sourceId: `dft-${invoiceId.toLowerCase()}`,
        issuedOn: "2026-10-20",
        buckets: {
          paidGoodsPence: 120_000,
          paidDeliveryPence: 0,
          refundedGoodsPence: 0,
          refundedDeliveryPence: 0,
        },
        request: { goodsPence: grossPence, deliveryPence: 0 },
        priorCredits: [],
      }),
    );
    const registered = must(
      await accounting.registry.register({
        document: note,
        sourceEventRef: `test:${randomUUID()}`,
      }),
    );
    await db.execute(sql`
      update accounting_document
         set state = 'issued', provider = 'books', attempts = 1,
             lease_token = null, lease_expires_at = null,
             provider_id = ${`books-${registered.stored.id}`}, provider_number = 'CN-TEST'
       where id = ${registered.stored.id}`);
  }

  beforeAll(async () => {
    await db.execute(sql`
      insert into accounting_source_setting (product, xero_mode, books_mode) values
        ('bid', 'off', 'dry_run'), ('shop', 'off', 'off'), ('lax_art', 'off', 'off')
      on conflict (product) do update
        set xero_mode = excluded.xero_mode, books_mode = excluded.books_mode`);
    for (const id of [staffId, buyerId, rivalId]) {
      await db.insert(user).values({
        id,
        name: id,
        email: `${id}@integration.test`,
        emailVerified: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await db
        .insert(bidIdentityDirectory)
        .values({
          subjectId: id,
          email: `${id}@integration.test`,
          name: id,
          identityCreatedAt: new Date(),
        })
        .onConflictDoNothing();
    }
    for (const [id, kind, subkind] of [
      [buyerEntity, "individual", "private_collector"],
      [rivalEntity, "individual", "private_collector"],
      [sellerEntity, "organisation", "gallery"],
    ] as const) {
      await db.insert(legalEntity).values({
        id,
        displayName: `Entity ${id.slice(0, 4)}`,
        kind,
        subkind,
        createdByUserId: staffId,
        status: "approved",
      });
    }
  });

  afterAll(async () => {
    const invoices = await db
      .select({ id: bidInvoice.id })
      .from(bidInvoice)
      .where(inArray(bidInvoice.lotId, lotIds));
    const invoiceIds = invoices.map((i) => i.id);
    if (invoiceIds.length > 0) {
      await db.delete(domainEvent).where(inArray(domainEvent.aggregateId, invoiceIds));
    }
    const payments = await db
      .select({ id: payment.id })
      .from(payment)
      .where(inArray(payment.lotId, lotIds));
    if (payments.length > 0) {
      await db.delete(domainEvent).where(
        inArray(
          domainEvent.aggregateId,
          payments.map((p) => p.id),
        ),
      );
    }
    await db.delete(lotReoffer).where(inArray(lotReoffer.lotId, lotIds));
    await db.delete(sellerConsent).where(inArray(sellerConsent.lotId, lotIds));
    await db.delete(buyerDefault).where(inArray(buyerDefault.lotId, lotIds));
    await db.delete(lotFulfilment).where(inArray(lotFulfilment.lotId, lotIds));
    await db.delete(saleSellerTerms).where(inArray(saleSellerTerms.lotId, lotIds));
    if (payments.length > 0) {
      await db.delete(paymentRefund).where(
        inArray(
          paymentRefund.paymentId,
          payments.map((p) => p.id),
        ),
      );
    }
    await db.delete(payment).where(inArray(payment.lotId, lotIds));
    // Follow-ups reference the credited invoice, so they go first.
    await db
      .delete(bidInvoice)
      .where(and(inArray(bidInvoice.lotId, lotIds), sql`follows_invoice_id is not null`));
    await db.delete(bidInvoice).where(inArray(bidInvoice.lotId, lotIds));
    await db.delete(bid).where(inArray(bid.lotId, lotIds));
    await db.delete(lot).where(inArray(lot.id, lotIds));
    await db
      .delete(legalEntity)
      .where(inArray(legalEntity.id, [buyerEntity, rivalEntity, sellerEntity]));
    const users = [staffId, buyerId, rivalId];
    await db.delete(bidIdentityDirectory).where(inArray(bidIdentityDirectory.subjectId, users));
    await db.delete(user).where(inArray(user.id, users));
    await db.execute(sql`
      update accounting_source_setting
         set xero_mode = case product when 'bid' then 'live' else 'off' end, books_mode = 'off'`);
    await closeDb(db);
  });

  it("reads a fully credited, cancelled invoice on a free lot as ready", async () => {
    const s = await defaultedSale();
    const view = await reader.read(s.invoiceId, "dry_run");
    expect(view?.facts).toMatchObject({
      invoice: { cancelled: true, totalPence: 120_000 },
      creditedPence: 120_000,
      followedByInvoiceId: null,
      lot: "free",
    });
    // Credit notes count in the mode Bid is aimed at and no other.
    expect((await reader.read(s.invoiceId, "live"))?.facts.creditedPence).toBe(0);
    expect((await reader.read(s.invoiceId, null))?.facts.creditedPence).toBe(0);
  });

  it("reads through the readers it is given, building none of its own", async () => {
    const s = await defaultedSale();
    const unapplied = vi.fn(drizzleReinvoiceReaders.unapplied);
    const documents = vi.fn(drizzleReinvoiceReaders.documents);
    const given = { unapplied, documents };
    expect(
      (await new DrizzleBidReinvoiceReader(db, given).read(s.invoiceId, "dry_run"))?.followedBy,
    ).toBeNull();
    expect(documents).toHaveBeenCalled();
    const outcome = await new DrizzleBidReinvoiceRepository(db, null, given).reinvoice({
      creditedInvoiceId: s.invoiceId,
      actorUserId: staffId,
      reason: "The buyer paid the day after the default",
      booksMode: "dry_run",
      raisedAt,
      dueAt,
      lateMoneyBlock,
    });
    expect(outcome.kind).toBe("raised");
    // The locks the repository takes read the open tasks through the one it was given.
    expect(unapplied).toHaveBeenCalled();
  });

  it("raises one new invoice that follows the credited one and leaves the credited one alone", async () => {
    const s = await defaultedSale();
    const outcome = await run(s.invoiceId);
    expect(outcome.kind).toBe("raised");
    if (outcome.kind !== "raised") return;

    const [credited] = await db.select().from(bidInvoice).where(eq(bidInvoice.id, s.invoiceId));
    expect(credited?.voidedAt).not.toBeNull();
    expect(credited?.followsInvoiceId).toBeNull();

    const [created] = await db
      .select()
      .from(bidInvoice)
      .where(eq(bidInvoice.id, outcome.newInvoiceId));
    expect(created).toMatchObject({
      lotId: s.lotId,
      buyerLegalEntityId: buyerEntity,
      sellerLegalEntityId: sellerEntity,
      totalPence: 120_000,
      followsInvoiceId: s.invoiceId,
      voidedAt: null,
      pricingPolicyId: "policy-1",
      number: null,
    });
    expect(created?.raisedAt).toEqual(raisedAt);
    expect(created?.dueAt).toEqual(dueAt);
    const lines = await db
      .select()
      .from(bidInvoiceLine)
      .where(eq(bidInvoiceLine.invoiceId, outcome.newInvoiceId))
      .orderBy(bidInvoiceLine.position);
    expect(lines.map((l) => [l.kind, l.amountPence])).toEqual([
      ["hammer", 100_000],
      ["buyers_premium", 20_000],
    ]);

    // The buyer's payment for it is waiting, and the seller's terms came with it.
    const [paid] = await db.select().from(payment).where(eq(payment.id, outcome.paymentId));
    expect(paid).toMatchObject({ invoiceId: outcome.newInvoiceId, status: "pending", buyerId });
    expect(Number(paid?.amount)).toBe(1200);
    const [terms] = await db
      .select()
      .from(saleSellerTerms)
      .where(eq(saleSellerTerms.paymentId, outcome.paymentId));
    expect(terms).toMatchObject({ basis: "lax_owned", hammerPence: 100_000 });
    // The cancelled invoice's payment stays cancelled.
    const [old] = await db.select().from(payment).where(eq(payment.id, s.paymentId));
    expect(old?.status).toBe("cancelled");

    // The sale is taken up again for the same buyer.
    const [lotRow] = await db.select().from(lot).where(eq(lot.id, s.lotId));
    expect(lotRow).toMatchObject({
      winnerId: buyerId,
      buyerLegalEntityId: buyerEntity,
      status: "ended",
    });
    const bids = await db.select().from(bid).where(eq(bid.lotId, s.lotId));
    expect(bids.filter((b) => b.isWinning).map((b) => b.bidderId)).toEqual([buyerId]);
    const [fulfilment] = await db
      .select()
      .from(lotFulfilment)
      .where(eq(lotFulfilment.lotId, s.lotId));
    expect(fulfilment).toMatchObject({ status: "awaiting_payment", paymentId: outcome.paymentId });

    // The books hear of the new invoice by its own reference, and the audit trail names who.
    const events = await db
      .select()
      .from(domainEvent)
      .where(eq(domainEvent.aggregateId, outcome.newInvoiceId))
      .orderBy(domainEvent.id);
    expect(events.map((e) => e.eventType)).toEqual(["invoice.raised", "invoice.reinvoiced"]);
    expect(events[0]?.payload).toMatchObject({ invoiceId: outcome.newInvoiceId, lotId: s.lotId });
    expect(events[1]).toMatchObject({ actorUserId: staffId });
    expect(events[1]?.payload).toMatchObject({
      creditedInvoiceId: s.invoiceId,
      newInvoiceId: outcome.newInvoiceId,
      key: `reinvoice:${s.invoiceId}`,
      reason: "The buyer paid the day after the default",
    });
    const credits = await db.execute<{ n: string }>(
      sql`select count(*)::text as n from accounting_document where kind = 'credit_note' and state = 'issued' and lax_reference like ${`%${s.invoiceId}`}`,
    );
    expect(credits.rows[0]?.n).toBe("1");
  });

  it("refuses a second request once an invoice follows, and the reader says so", async () => {
    const s = await defaultedSale();
    const first = await run(s.invoiceId);
    expect(first.kind).toBe("raised");
    const again = await run(s.invoiceId);
    expect(again).toMatchObject({ kind: "refused", code: "already_followed" });
    const view = await reader.read(s.invoiceId, "dry_run");
    expect(view?.followedBy?.invoiceId).toBe(first.kind === "raised" ? first.newInvoiceId : "");
    const followers = await db
      .select()
      .from(bidInvoice)
      .where(eq(bidInvoice.followsInvoiceId, s.invoiceId));
    expect(followers).toHaveLength(1);
  });

  it("raises one invoice when the same request is submitted twice at once", async () => {
    const s = await defaultedSale();
    const results = await Promise.all([run(s.invoiceId), run(s.invoiceId), run(s.invoiceId)]);
    expect(results.filter((r) => r.kind === "raised")).toHaveLength(1);
    expect(results.filter((r) => r.kind === "refused")).toHaveLength(2);
    const followers = await db
      .select()
      .from(bidInvoice)
      .where(eq(bidInvoice.followsInvoiceId, s.invoiceId));
    expect(followers).toHaveLength(1);
    const payments = await db
      .select()
      .from(payment)
      .where(and(eq(payment.lotId, s.lotId), eq(payment.status, "pending")));
    expect(payments).toHaveLength(1);
  });

  it("refuses when the credit note is not issued, covers only part, or is in another mode", async () => {
    const none = await defaultedSale({ credit: null });
    expect(await run(none.invoiceId)).toMatchObject({ kind: "refused", code: "not_credited" });
    const part = await defaultedSale({ credit: 50_000 });
    expect(await run(part.invoiceId)).toMatchObject({ kind: "refused", code: "partly_credited" });
    const full = await defaultedSale();
    expect(await run(full.invoiceId, "live")).toMatchObject({
      kind: "refused",
      code: "not_credited",
    });
    expect(await run(full.invoiceId, null)).toMatchObject({
      kind: "refused",
      code: "not_credited",
    });
    for (const s of [none, part, full]) {
      const followers = await db
        .select()
        .from(bidInvoice)
        .where(eq(bidInvoice.followsInvoiceId, s.invoiceId));
      expect(followers).toHaveLength(0);
    }
  });

  it("will not invoice from records that disagree about the buyer, and leaves nothing behind", async () => {
    const s = await defaultedSale();
    await db
      .update(payment)
      .set({ buyerLegalEntityId: rivalEntity })
      .where(eq(payment.id, s.paymentId));
    await expect(run(s.invoiceId)).rejects.toThrow(/does not agree/);
    const followers = await db
      .select()
      .from(bidInvoice)
      .where(eq(bidInvoice.followsInvoiceId, s.invoiceId));
    expect(followers).toHaveLength(0);
    const [lotRow] = await db.select().from(lot).where(eq(lot.id, s.lotId));
    expect(lotRow?.winnerId).toBeNull();
  });

  it("takes the sale up again at the invoiced hammer price, as a re-award does", async () => {
    const s = await defaultedSale();
    await db
      .update(lot)
      .set({ currentPrice: "5.00", endTime: new Date("2026-10-10T10:00:00Z") })
      .where(eq(lot.id, s.lotId));
    expect((await run(s.invoiceId)).kind).toBe("raised");
    const [lotRow] = await db.select().from(lot).where(eq(lot.id, s.lotId));
    expect(Number(lotRow?.currentPrice)).toBe(1000);
    expect(lotRow?.endTime).toEqual(raisedAt);
  });

  it("refuses an earlier default's invoice once the lot has defaulted again", async () => {
    const first = await defaultedSale();
    // A later default on the same lot, on its own cancelled invoice.
    const [later] = await db
      .insert(bidInvoice)
      .values({
        lotId: first.lotId,
        buyerLegalEntityId: buyerEntity,
        sellerLegalEntityId: sellerEntity,
        totalPence: 100_000,
        raisedAt: new Date("2026-11-11T10:00:00Z"),
        dueAt: new Date("2026-11-18T22:59:59Z"),
        pricingPolicyId: "policy-1",
        voidedAt: new Date("2026-11-20T10:00:00Z"),
      })
      .returning();
    const [laterPayment] = await db
      .insert(payment)
      .values({
        lotId: first.lotId,
        buyerId,
        buyerLegalEntityId: buyerEntity,
        sellerLegalEntityId: sellerEntity,
        amount: "1000.00",
        platformFee: "0.00",
        status: "cancelled",
        invoiceId: later?.id as string,
      })
      .returning();
    await db.insert(buyerDefault).values({
      lotId: first.lotId,
      paymentId: laterPayment?.id as string,
      buyerId,
      buyerLegalEntityId: buyerEntity,
      sellerLegalEntityId: sellerEntity,
      hammerPrice: "1000.00",
      wonAt: new Date("2026-11-10T10:00:00Z"),
      reason: "No payment again",
      outcome: "returned_to_inventory",
      actorUserId: staffId,
    });
    expect((await reader.read(first.invoiceId, "dry_run"))?.latestDefault).toBe(false);
    expect(await run(first.invoiceId)).toMatchObject({
      kind: "refused",
      code: "not_latest_default",
    });
    expect((await reader.read(later?.id as string, "dry_run"))?.latestDefault).toBe(true);
  });

  it("refuses an invoice no buyer default cancelled", async () => {
    const s = await defaultedSale();
    await db.delete(buyerDefault).where(eq(buyerDefault.lotId, s.lotId));
    expect(await run(s.invoiceId)).toMatchObject({ kind: "refused", code: "not_latest_default" });
  });

  it("refuses when the payment is not cancelled, or the seller terms are missing", async () => {
    const live = await defaultedSale({ paymentStatus: "pending" });
    expect(await run(live.invoiceId)).toMatchObject({
      kind: "refused",
      code: "payment_not_cancelled",
    });
    const noTerms = await defaultedSale({ terms: false });
    expect(await run(noTerms.invoiceId)).toMatchObject({ kind: "refused", code: "terms_missing" });
    for (const s of [live, noTerms]) {
      const followers = await db
        .select()
        .from(bidInvoice)
        .where(eq(bidInvoice.followsInvoiceId, s.invoiceId));
      expect(followers).toHaveLength(0);
    }
  });

  describe("money that arrived after the default", () => {
    const resolvedFor = async (key: string) =>
      (
        await db.execute<{ n: string }>(sql`
          select count(*)::text as n from domain_events
           where event_type = 'payment.unapplied_money_resolved'
             and payload->>'dedupeKey' = ${key}`)
      ).rows[0]?.n;

    /** What the payment webhook leaves for a payment taken on a cancelled payment. */
    async function lateMoney(
      s: { paymentId: string },
      over: { amountCents?: number; group?: boolean; pi?: string; noCharge?: boolean } = {},
    ) {
      const pi = over.pi ?? `pi_late_${randomUUID()}`;
      const key = `invoice_cancelled:${pi}`;
      await db.insert(domainEvent).values({
        aggregateType: "payment",
        aggregateId: s.paymentId,
        eventType: "payment.unapplied_money_received",
        producer: "apps/api",
        payload: {
          reason: "invoice_cancelled",
          paymentId: s.paymentId,
          paymentGroupId: over.group ? randomUUID() : null,
          stripePaymentIntentId: pi,
          stripeChargeId: over.noCharge ? null : `ch_${pi}`,
          stripeCustomerId: null,
          amountCents: over.amountCents ?? 120_000,
          currency: "GBP",
          dedupeKey: key,
        },
        schemaVersion: 1,
      });
      return { pi, key, charge: `ch_${pi}` };
    }

    it("refuses money that is on hold, asking the gate for the payer, and leaves nothing behind", async () => {
      const s = await defaultedSale();
      await lateMoney(s);
      lateMoneyBlock.mockClear();
      lateMoneyBlock.mockResolvedValueOnce("hold");
      capture.mockClear();
      expect(await run(s.invoiceId)).toMatchObject({ kind: "refused", code: "late_money_held" });
      expect(lateMoneyBlock).toHaveBeenCalledWith({ buyerId, buyerLegalEntityId: buyerEntity });
      expect(capture).not.toHaveBeenCalled();
      const followers = await db
        .select()
        .from(bidInvoice)
        .where(eq(bidInvoice.followsInvoiceId, s.invoiceId));
      expect(followers).toHaveLength(0);
      // Once the hold is cleared the same request goes through.
      expect((await run(s.invoiceId)).kind).toBe("raised");
    });

    it("refuses money of an account that cannot take payments in its own words", async () => {
      const s = await defaultedSale();
      await lateMoney(s);
      lateMoneyBlock.mockResolvedValueOnce("account");
      capture.mockClear();
      expect(await run(s.invoiceId)).toMatchObject({
        kind: "refused",
        code: "late_money_account_blocked",
      });
      expect(capture).not.toHaveBeenCalled();
    });

    it("does not ask the gate when no money arrived", async () => {
      const s = await defaultedSale();
      lateMoneyBlock.mockClear();
      expect((await run(s.invoiceId)).kind).toBe("raised");
      expect(lateMoneyBlock).not.toHaveBeenCalled();
    });

    /** What the refund webhook writes under a task's key. */
    const refundSeen = (
      s: { paymentId: string },
      late: { key: string; charge: string },
      figures: { refundedPence: number; unsettledPence: number },
    ) =>
      db.insert(domainEvent).values({
        aggregateType: "payment",
        aggregateId: s.paymentId,
        eventType: "payment.unapplied_money_refund_seen",
        producer: "apps/api",
        payload: { dedupeKey: late.key, stripeChargeId: late.charge, ...figures },
        schemaVersion: 1,
      });

    it("refuses money a refund was seen for, in the words of how far the refund has got", async () => {
      const part = await defaultedSale();
      const partLate = await lateMoney(part);
      await refundSeen(part, partLate, { refundedPence: 50_000, unsettledPence: 0 });
      capture.mockClear();
      expect(await run(part.invoiceId)).toMatchObject({
        kind: "refused",
        code: "late_money_part_refunded",
      });
      expect(capture).not.toHaveBeenCalled();
      const view = await reader.read(part.invoiceId, "dry_run");
      expect(view?.lateMoney).toBeNull();
      // Codes only: the sentence is written in the accounting domain, not here.
      expect(view?.lateMoneyRefusal).toEqual({ code: "late_money_part_refunded" });

      const pending = await defaultedSale();
      await refundSeen(pending, await lateMoney(pending), {
        refundedPence: 0,
        unsettledPence: 120_000,
      });
      expect(await run(pending.invoiceId)).toMatchObject({
        kind: "refused",
        code: "late_money_refund_pending",
      });

      const whole = await defaultedSale();
      await refundSeen(whole, await lateMoney(whole), {
        refundedPence: 120_000,
        unsettledPence: 0,
      });
      expect(await run(whole.invoiceId)).toMatchObject({
        kind: "refused",
        code: "late_money_refunded",
      });
    });

    it("lets a refund that failed go: the latest report counts, and a failed one blocks nothing", async () => {
      const s = await defaultedSale();
      const late = await lateMoney(s);
      await refundSeen(s, late, { refundedPence: 0, unsettledPence: 120_000 });
      expect((await reader.read(s.invoiceId, "dry_run"))?.lateMoneyRefusal?.code).toBe(
        "late_money_refund_pending",
      );
      // Stripe then reports the refund failed: nothing back, nothing pending.
      await refundSeen(s, late, { refundedPence: 0, unsettledPence: 0 });
      const view = await reader.read(s.invoiceId, "dry_run");
      expect(view?.lateMoneyRefusal).toBeNull();
      expect(view?.lateMoney?.amountPence).toBe(120_000);
      expect((await run(s.invoiceId)).kind).toBe("raised");
    });

    it("reads money of a wrong amount (amount_mismatch) the same way, and closes its task when applied", async () => {
      const s = await defaultedSale();
      const pi = `pi_late_${randomUUID()}`;
      const key = `amount_mismatch:${pi}`;
      await db.insert(domainEvent).values({
        aggregateType: "payment",
        aggregateId: s.paymentId,
        eventType: "payment.unapplied_money_received",
        producer: "apps/api",
        payload: {
          reason: "amount_mismatch",
          paymentId: s.paymentId,
          paymentGroupId: null,
          stripePaymentIntentId: pi,
          stripeChargeId: `ch_${pi}`,
          stripeCustomerId: null,
          amountCents: 120_000,
          currency: "GBP",
          dedupeKey: key,
        },
        schemaVersion: 1,
      });
      const view = await reader.read(s.invoiceId, "dry_run");
      expect(view?.lateMoney?.amountPence).toBe(120_000);
      // The capture closes tasks by the domain's list, which holds every reason read here.
      expect(UNAPPLIED_MONEY_CLOSED_BY_CAPTURE).toContain("amount_mismatch");
      expect((await run(s.invoiceId)).kind).toBe("raised");
    });

    /** What finance's refund of the blocked capture leaves: the payment refunded, its refund recorded. */
    async function refundBlockedCapture(paymentId: string) {
      await new DrizzlePaymentRepository(db).applyRefundedFromCancelledInTransaction(
        db,
        paymentId,
        "re_blocked",
      );
      await db.insert(paymentRefund).values({
        paymentId,
        idempotencyKey: `blocked_capture_refund:${paymentId}`,
        stripeRefundId: "re_blocked",
        amountPence: 120_000,
        currency: "GBP",
        source: "blocked_capture",
      });
    }

    /** The webhook that follows a refund of the money: the task is closed. */
    const closeByRefund = (paymentId: string, late: { key: string; charge: string }) =>
      db.insert(domainEvent).values({
        aggregateType: "payment",
        aggregateId: paymentId,
        eventType: "payment.unapplied_money_resolved",
        producer: "apps/api",
        payload: { dedupeKey: late.key, via: "charge_refunded", stripeChargeId: late.charge },
        schemaVersion: 1,
      });

    it("follows a payment a blocked-capture refund moved cancelled to refunded, once its task is closed: the buyer pays the new invoice, nothing applied", async () => {
      const s = await defaultedSale();
      const late = await lateMoney(s);
      await refundBlockedCapture(s.paymentId);
      await closeByRefund(s.paymentId, late);
      const [after] = await db.select().from(payment).where(eq(payment.id, s.paymentId));
      expect(after?.status).toBe("refunded");
      capture.mockClear();
      const outcome = await run(s.invoiceId);
      expect(outcome.kind).toBe("raised");
      if (outcome.kind !== "raised") return;
      expect(capture).not.toHaveBeenCalled();
      const [fresh] = await db.select().from(payment).where(eq(payment.id, outcome.paymentId));
      expect(fresh?.status).toBe("pending");
    });

    it("waits while money for the refunded payment is still open: the refund not final, or a second charge", async () => {
      // The refund of the blocked capture is recorded, but its charge.refunded has not closed the task.
      const pending = await defaultedSale();
      await lateMoney(pending);
      await refundBlockedCapture(pending.paymentId);
      capture.mockClear();
      expect(await run(pending.invoiceId)).toMatchObject({
        kind: "refused",
        code: "late_money_refund_open",
      });
      expect((await reader.read(pending.invoiceId, "dry_run"))?.lateMoneyRefusal).toEqual({
        code: "late_money_refund_open",
      });

      // The buyer paid twice (charges A and B): A was refunded and its task closed, B is still held.
      const twice = await defaultedSale();
      const a = await lateMoney(twice);
      await lateMoney(twice);
      await refundBlockedCapture(twice.paymentId);
      await closeByRefund(twice.paymentId, a);
      expect(await run(twice.invoiceId)).toMatchObject({
        kind: "refused",
        code: "late_money_refund_open",
      });
      expect(capture).not.toHaveBeenCalled();
      const followers = await db
        .select()
        .from(bidInvoice)
        .where(inArray(bidInvoice.followsInvoiceId, [pending.invoiceId, twice.invoiceId]));
      expect(followers).toHaveLength(0);
    });

    it("never follows a refunded payment that held a sale's money, or any other status", async () => {
      const heldMoney = await defaultedSale({ paymentStatus: "refunded" });
      await db.insert(domainEvent).values({
        aggregateType: "payment",
        aggregateId: heldMoney.paymentId,
        eventType: "payment.captured",
        producer: "packages/db",
        payload: { paymentId: heldMoney.paymentId },
        schemaVersion: 1,
      });
      expect(await run(heldMoney.invoiceId)).toMatchObject({
        kind: "refused",
        code: "payment_not_cancelled",
      });
      // Refunded with no blocked-capture refund on record is not the cancelled payment's refund.
      const unrecorded = await defaultedSale({ paymentStatus: "refunded" });
      expect(await run(unrecorded.invoiceId)).toMatchObject({
        kind: "refused",
        code: "payment_not_cancelled",
      });
      const captured = await defaultedSale({ paymentStatus: "captured" });
      expect(await run(captured.invoiceId)).toMatchObject({
        kind: "refused",
        code: "payment_not_cancelled",
      });
    });

    it("does not count a blocked-capture refund that was reversed or failed: nothing went back", async () => {
      const s = await defaultedSale();
      const late = await lateMoney(s);
      await refundBlockedCapture(s.paymentId);
      await closeByRefund(s.paymentId, late);
      // Stripe then reports the refund failed: its row is netted off by a reversal row.
      await db.insert(paymentRefund).values({
        paymentId: s.paymentId,
        idempotencyKey: `blocked_capture_reversal:${s.paymentId}`,
        stripeRefundId: "re_blocked",
        amountPence: -120_000,
        currency: "GBP",
        source: "refund_reversal",
      });
      expect((await reader.read(s.invoiceId, "dry_run"))?.paymentRefusal).toBe(
        "payment_not_cancelled",
      );
      expect(await run(s.invoiceId)).toMatchObject({
        kind: "refused",
        code: "payment_not_cancelled",
      });

      // A refund that is only partly reversed still left money with the buyer.
      const part = await defaultedSale();
      const partLate = await lateMoney(part);
      await refundBlockedCapture(part.paymentId);
      await closeByRefund(part.paymentId, partLate);
      await db.insert(paymentRefund).values({
        paymentId: part.paymentId,
        idempotencyKey: `blocked_capture_reversal:${part.paymentId}`,
        stripeRefundId: "re_blocked",
        amountPence: -20_000,
        currency: "GBP",
        source: "refund_reversal",
      });
      expect((await reader.read(part.invoiceId, "dry_run"))?.paymentRefusal).toBeNull();
      expect((await run(part.invoiceId)).kind).toBe("raised");
    });

    it("the card and the action agree on the payment: what the reader offers is what the action accepts", async () => {
      // Refunded with no blocked-capture refund recorded: refused by both, never "Available".
      const unrecorded = await defaultedSale({ paymentStatus: "refunded" });
      expect((await reader.read(unrecorded.invoiceId, "dry_run"))?.paymentRefusal).toBe(
        "payment_not_cancelled",
      );
      expect(await run(unrecorded.invoiceId)).toMatchObject({ code: "payment_not_cancelled" });

      const captured = await defaultedSale({ paymentStatus: "captured" });
      expect((await reader.read(captured.invoiceId, "dry_run"))?.paymentRefusal).toBe(
        "payment_not_cancelled",
      );

      // A cancelled payment, and a refunded one whose blocked-capture refund stands, are offered.
      const cancelled = await defaultedSale();
      expect((await reader.read(cancelled.invoiceId, "dry_run"))?.paymentRefusal).toBeNull();
      const refundedBlocked = await defaultedSale();
      const late = await lateMoney(refundedBlocked);
      await refundBlockedCapture(refundedBlocked.paymentId);
      await closeByRefund(refundedBlocked.paymentId, late);
      expect((await reader.read(refundedBlocked.invoiceId, "dry_run"))?.paymentRefusal).toBeNull();
      expect((await run(refundedBlocked.invoiceId)).kind).toBe("raised");
    });

    it("reads what the buyer already paid, and applies it to the new invoice", async () => {
      const s = await defaultedSale();
      const late = await lateMoney(s);
      const view = await reader.read(s.invoiceId, "dry_run");
      expect(view?.lateMoney).toEqual({
        payer: { buyerId, buyerLegalEntityId: buyerEntity },
        amountPence: 120_000,
        stripePaymentIntentId: late.pi,
        stripeChargeId: late.charge,
      });
      expect(view?.lateMoneyRefusal).toBeNull();

      capture.mockClear();
      const outcome = await run(s.invoiceId);
      expect(outcome.kind).toBe("raised");
      if (outcome.kind !== "raised") return;
      // Captured from that intent and charge, for the new invoice's payment only, once.
      expect(capture).toHaveBeenCalledTimes(1);
      expect(capture.mock.calls[0]?.[0]).toMatchObject({
        paymentId: outcome.paymentId,
        stripePaymentIntentId: late.pi,
        stripeChargeId: late.charge,
        actorUserId: staffId,
      });
      expect(outcome.afterCommit).toBeTypeOf("function");
      const [fresh] = await db.select().from(payment).where(eq(payment.id, outcome.paymentId));
      expect(fresh).toMatchObject({ status: "captured", stripeChargeId: late.charge });
      const [old] = await db.select().from(payment).where(eq(payment.id, s.paymentId));
      expect(old?.status).toBe("cancelled");
      const captured = await db
        .select()
        .from(domainEvent)
        .where(
          and(
            eq(domainEvent.eventType, "payment.captured"),
            inArray(domainEvent.aggregateId, [outcome.paymentId, s.paymentId]),
          ),
        );
      expect(captured.map((e) => e.aggregateId)).toEqual([outcome.paymentId]);
      // The invoice is announced before its payment is.
      const [raised] = await db
        .select({ id: domainEvent.id })
        .from(domainEvent)
        .where(
          and(
            eq(domainEvent.aggregateId, outcome.newInvoiceId),
            eq(domainEvent.eventType, "invoice.raised"),
          ),
        );
      expect((raised?.id ?? 0) < (captured[0]?.id ?? 0)).toBe(true);
    });

    it("is not captured when nothing has arrived: the buyer pays the new invoice", async () => {
      const s = await defaultedSale();
      capture.mockClear();
      const outcome = await run(s.invoiceId);
      expect(outcome.kind).toBe("raised");
      expect(capture).not.toHaveBeenCalled();
      if (outcome.kind === "raised") expect(outcome.afterCommit).toBeUndefined();
      expect((await reader.read(s.invoiceId, "dry_run"))?.lateMoney).toBeNull();
    });

    it("leaves nothing behind when the capture fails", async () => {
      const s = await defaultedSale();
      await lateMoney(s);
      capture.mockRejectedValueOnce(new Error("capture failed"));
      await expect(run(s.invoiceId)).rejects.toThrow(/capture failed/);
      const followers = await db
        .select()
        .from(bidInvoice)
        .where(eq(bidInvoice.followsInvoiceId, s.invoiceId));
      expect(followers).toHaveLength(0);
      const open = await db
        .select()
        .from(payment)
        .where(and(eq(payment.lotId, s.lotId), eq(payment.status, "pending")));
      expect(open).toHaveLength(0);
    });

    it("refuses money the rule leaves for a refund, or this capture cannot apply, with the reason", async () => {
      const more = await defaultedSale();
      await lateMoney(more, { amountCents: 130_000 });
      expect(await run(more.invoiceId)).toMatchObject({
        kind: "refused",
        code: "late_money_overpaid",
      });
      const part = await defaultedSale();
      await lateMoney(part, { amountCents: 60_000 });
      expect(await run(part.invoiceId)).toMatchObject({
        kind: "refused",
        code: "late_money_part_paid",
      });
      const twice = await defaultedSale();
      await lateMoney(twice);
      await lateMoney(twice);
      expect(await run(twice.invoiceId)).toMatchObject({
        kind: "refused",
        code: "late_money_more_than_one",
      });
      const group = await defaultedSale();
      await lateMoney(group, { group: true });
      expect(await run(group.invoiceId)).toMatchObject({
        kind: "refused",
        code: "late_money_in_group",
      });
      for (const s of [more, part, twice, group]) {
        const followers = await db
          .select()
          .from(bidInvoice)
          .where(eq(bidInvoice.followsInvoiceId, s.invoiceId));
        expect(followers).toHaveLength(0);
        const view = await reader.read(s.invoiceId, "dry_run");
        expect(view?.lateMoneyRefusal?.code).toMatch(/^late_money_/);
      }
    });

    it("refuses money with no charge recorded, so Stripe is never asked inside the transaction", async () => {
      const s = await defaultedSale();
      await lateMoney(s, { noCharge: true });
      expect(await run(s.invoiceId)).toMatchObject({
        kind: "refused",
        code: "late_money_no_charge",
      });
    });

    it("reads late money kept as an amount mismatch, and refuses it with the reason", async () => {
      const s = await defaultedSale();
      const pi = `pi_mm_${randomUUID()}`;
      await db.insert(domainEvent).values({
        aggregateType: "payment",
        aggregateId: s.paymentId,
        eventType: "payment.unapplied_money_received",
        producer: "apps/api",
        payload: {
          reason: "amount_mismatch",
          paymentId: s.paymentId,
          paymentGroupId: null,
          stripePaymentIntentId: pi,
          stripeChargeId: `ch_${pi}`,
          stripeCustomerId: null,
          amountCents: 60_000,
          currency: "GBP",
          dedupeKey: `amount_mismatch:${pi}`,
        },
        schemaVersion: 1,
      });
      expect(await run(s.invoiceId)).toMatchObject({
        kind: "refused",
        code: "late_money_part_paid",
      });
    });

    const blockedEvent = (paymentId: string, chargeId: string) =>
      db.insert(domainEvent).values({
        aggregateType: "payment",
        aggregateId: paymentId,
        eventType: "payment.capture_blocked_terminal_status",
        payload: {
          paymentId,
          stripePaymentIntentId: `pi_${chargeId}`,
          stripeChargeId: chargeId,
          amountCents: 120_000,
          statusBefore: "cancelled",
        },
        producer: "integration-test",
        schemaVersion: 1,
      });
    const inbox = async (paymentId: string) =>
      (await new DrizzleAdminWorkItemsReader(db).listBlockedCaptures(500)).filter(
        (i) => i.sourceId === paymentId,
      );

    it("keeps the closed-payment item after a follow-up that does not hold the charge", async () => {
      const s = await defaultedSale();
      const chargeId = `ch_follow_${randomUUID()}`;
      await blockedEvent(s.paymentId, chargeId);
      expect(await inbox(s.paymentId)).toHaveLength(1);
      expect((await run(s.invoiceId)).kind).toBe("raised");
      // Only a payment holding the charge means the money was applied: a follow-up alone does not.
      expect(await inbox(s.paymentId)).toHaveLength(1);
      const repo = new DrizzlePaymentRepository(db);
      expect(
        await db.transaction((tx) =>
          repo.isBlockedMoneyAppliedInTransaction(tx, s.paymentId, chargeId),
        ),
      ).toBe(false);
    });

    it("drops the closed-payment item once another payment holds its charge", async () => {
      const s = await defaultedSale();
      const chargeId = `ch_held_${randomUUID()}`;
      await blockedEvent(s.paymentId, chargeId);
      expect(await inbox(s.paymentId)).toHaveLength(1);
      const [source] = await db.select().from(payment).where(eq(payment.id, s.paymentId));
      const { id: _id, ...copy } = source as typeof payment.$inferSelect;
      await db.insert(payment).values({
        ...copy,
        invoiceId: null,
        status: "captured",
        stripeChargeId: chargeId,
        stripePaymentIntentId: null,
      });
      expect(await inbox(s.paymentId)).toEqual([]);
      expect(
        await db.transaction((tx) =>
          new DrizzlePaymentRepository(db).isBlockedMoneyAppliedInTransaction(
            tx,
            s.paymentId,
            chargeId,
          ),
        ),
      ).toBe(true);
    });

    it("points the closed-payment work item at the lot's Buyer default card", async () => {
      const s = await defaultedSale();
      await db.insert(domainEvent).values({
        aggregateType: "payment",
        aggregateId: s.paymentId,
        eventType: "payment.capture_blocked_terminal_status",
        payload: {
          paymentId: s.paymentId,
          stripePaymentIntentId: "pi_blocked_default",
          stripeChargeId: "ch_blocked_default",
          amountCents: 120_000,
          statusBefore: "cancelled",
        },
        producer: "integration-test",
        schemaVersion: 1,
      });
      const items = await new DrizzleAdminWorkItemsReader(db).listBlockedCaptures(500);
      const mine = items.find((i) => i.sourceId === s.paymentId);
      expect(mine).toMatchObject({
        kind: "payment_capture_blocked",
        reinvoiceHref: `/admin/lots/${s.lotId}`,
      });
    });

    it("does not count money already refunded (its task is closed)", async () => {
      const s = await defaultedSale();
      const late = await lateMoney(s);
      await db.insert(domainEvent).values({
        aggregateType: "payment",
        aggregateId: s.paymentId,
        eventType: "payment.unapplied_money_resolved",
        producer: "apps/api",
        payload: { dedupeKey: late.key, via: "charge_refunded", stripeChargeId: late.charge },
        schemaVersion: 1,
      });
      expect(await resolvedFor(late.key)).toBe("1");
      expect((await reader.read(s.invoiceId, "dry_run"))?.lateMoney).toBeNull();
      expect((await run(s.invoiceId)).kind).toBe("raised");
    });
  });

  it("refuses an invoice that still stands", async () => {
    const s = await defaultedSale();
    await db.update(bidInvoice).set({ voidedAt: null }).where(eq(bidInvoice.id, s.invoiceId));
    expect(await run(s.invoiceId)).toMatchObject({ kind: "refused", code: "not_cancelled" });
  });

  it("refuses a lot that went back to inventory, has an open offer, or was sold again", async () => {
    const inventory = await defaultedSale({ lotStatus: "draft" });
    expect(await run(inventory.invoiceId)).toMatchObject({
      kind: "refused",
      code: "lot_returned_to_inventory",
    });

    const offered = await defaultedSale();
    const [def] = await db
      .select({ id: buyerDefault.id })
      .from(buyerDefault)
      .where(eq(buyerDefault.lotId, offered.lotId));
    const [rivalBid] = await db
      .select({ id: bid.id })
      .from(bid)
      .where(and(eq(bid.lotId, offered.lotId), eq(bid.bidderId, rivalId)));
    await db.transaction((tx) =>
      new DrizzleLotReofferRepository().create(tx, {
        lotId: offered.lotId,
        buyerDefaultId: def?.id as string,
        sequence: 1,
        offeredUserId: rivalId,
        offeredLegalEntityId: rivalEntity,
        sourceBidId: rivalBid?.id as string,
        amountPence: 90_000,
        status: "awaiting_seller",
        sellerLegalEntityId: sellerEntity,
        consent: {
          status: "requested",
          channel: null,
          terms: {
            amountPence: 90_000,
            originalHammerPence: 100_000,
            proceedsAtOfferPence: 72_000,
            proceedsAtOriginalPence: 80_000,
            reservePence: null,
          },
          requestedAt: new Date("2026-11-10T10:00:00Z"),
          dueAt: new Date("2026-11-13T17:00:00Z"),
        },
        createdBy: staffId,
      }),
    );
    expect(await run(offered.invoiceId)).toMatchObject({ kind: "refused", code: "offer_open" });

    const sold = await defaultedSale();
    await db
      .update(lot)
      .set({ winnerId: rivalId, buyerLegalEntityId: rivalEntity })
      .where(eq(lot.id, sold.lotId));
    expect(await run(sold.invoiceId)).toMatchObject({ kind: "refused", code: "sold_again" });
    expect(await run(randomUUID())).toEqual({ kind: "not_found" });
  });

  it("is stopped by the database too: one credited invoice cannot have two followers or follow itself", async () => {
    const s = await defaultedSale();
    const made = await run(s.invoiceId);
    expect(made.kind).toBe("raised");
    const row = {
      lotId: s.lotId,
      buyerLegalEntityId: buyerEntity,
      sellerLegalEntityId: sellerEntity,
      totalPence: 120_000,
      raisedAt,
      dueAt,
    };
    await expect(
      db.insert(bidInvoice).values({ ...row, followsInvoiceId: s.invoiceId }),
    ).rejects.toThrow();
    await expect(
      db.execute(sql`update bid_invoice set follows_invoice_id = id where id = ${s.invoiceId}`),
    ).rejects.toThrow();
  });
});
