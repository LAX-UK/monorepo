import { randomUUID } from "node:crypto";
import {
  type Result,
  buildContact,
  buildCreditNoteFor,
  buildInvoice,
} from "@auction/accounting-domain";
import { closeDb, createDb } from "@auction/db";
import {
  accountingDocumentCopy,
  bid,
  bidIdentityDirectory,
  bidInvoice,
  bidInvoiceLine,
  bidUserProfile,
  buyerDefault,
  domainEvent,
  legalEntity,
  lot,
  lotFulfilment,
  payment,
  paymentRefund,
  payout,
  payoutLine,
  processedStripeEvents,
  saleSellerTerms,
} from "@auction/db/schema";
import {
  DrizzleAccountPurchaseFactsReader,
  DrizzleAdminWorkItemsReader,
  DrizzleBidInvoiceBooksReader,
  DrizzleBidInvoiceRepository,
  DrizzleBidReinvoiceReader,
  DrizzleBidReinvoiceRepository,
  DrizzlePaySeveralInvoiceFlagsReader,
  DrizzlePaymentRefundRepository,
  DrizzlePaymentRepository,
  DrizzlePaymentWebhookLookupReader,
  DrizzlePayoutRepository,
  DrizzleUnappliedMoneyReader,
  createAccountingRepositories,
} from "@auction/persistence/repositories";
import { and, eq, inArray, like, sql } from "drizzle-orm";
import type Stripe from "stripe";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { FakeChargeRefunds } from "../../test/fake-charge-refunds.js";
import { transactionRunnerFromDb } from "../../test/transaction-runner-from-db.js";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../../testing/identity-user-fixtures.js";
import { DomainEventSink } from "../domain-event-sink.js";
import { DomainEventPublisher } from "../domain-event.publisher.js";
import { PurchaseCandidateReader } from "../organisation-buying/purchase-candidate.reader.js";
import { PurchaseInvoiceBooksService } from "../organisation-buying/purchase-invoice-books.service.js";
import { refundBlockedCapture } from "../payment/payment-blocked-capture-ops.js";
import { PaymentCaptureService } from "../payment/payment-capture.service.js";
import type { PaymentCaptureBlock } from "../payment/payment-eligibility.gate.js";
import { UnappliedMoneyRecorder } from "../payment/unapplied-money.recorder.js";
import { PayoutAdjustmentService } from "../payout/payout-adjustment.service.js";
import { StripePaymentWebhookService } from "../stripe-payment-webhook.service.js";
import { handleChargeRefunded } from "../stripe-webhook/checkout-refund-handlers.js";
import { PaymentIntentSucceededHandler } from "../stripe-webhook/payment-intent-succeeded.handler.js";
import type { StripePaymentWebhookDeps } from "../stripe-webhook/payment-webhook-lookup.js";
import { UnappliedMoneyRefundHandler } from "../stripe-webhook/unapplied-money-refund.handler.js";
import { BidReinvoiceService } from "./bid-reinvoice.service.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const LOCK_NAME = "worker.accounting-tables.integration-tests";

function must<T, C extends string>(result: Result<T, C>): T {
  if (!result.ok) throw new Error(`${result.refusal.code}: ${result.refusal.message}`);
  return result.value;
}

const finance = { userId: "", role: "staff" as const, staffRoles: ["finance" as const] };

/**
 * A buyer defaults, the invoice is cancelled by a credit note, and then the buyer's card payment
 * for the cancelled invoice goes through. Re-invoicing applies that money to the new invoice: it is
 * paid, nothing is left to charge, the finance task closes, and the money is booked once.
 */
describe.skipIf(!HAS_DB)("re-invoice applies late money (integration)", { timeout: 60_000 }, () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const runner = transactionRunnerFromDb(db);
  const payments = new DrizzlePaymentRepository(db);
  const events = new DomainEventSink(new DomainEventPublisher(), db);
  const unapplied = new DrizzleUnappliedMoneyReader(db);
  const recorder = new UnappliedMoneyRecorder(unapplied, events);
  const accounting = createAccountingRepositories(db, { now: () => new Date() });
  const capture = new PaymentCaptureService(
    runner,
    payments,
    { findById: async () => null } as never,
    { findById: async () => null } as never,
    events,
    null,
    {} as never,
    null,
    null,
    null,
    null,
    recorder,
  );
  const chargeRefunds = new FakeChargeRefunds();
  const webhook = new PaymentIntentSucceededHandler({
    transactionRunner: runner,
    payments,
    paymentRefunds: new DrizzlePaymentRefundRepository(db),
    paymentCapture: capture,
    domainEventSink: events,
    unappliedMoney: recorder,
    chargeRefunds,
    paymentEligibility: null,
  } as unknown as StripePaymentWebhookDeps);
  const refundLedger = new DrizzlePaymentRefundRepository(db);
  const payouts = new DrizzlePayoutRepository(db);
  const payoutAdjustments = new PayoutAdjustmentService(
    runner,
    payouts,
    (_root, tx) => new DrizzlePayoutRepository(tx),
  );
  // The route's service, with the refund handler for unapplied money in front of the invoice path.
  const webhooks = new StripePaymentWebhookService(
    runner,
    new DrizzlePaymentWebhookLookupReader(db),
    payments,
    payouts,
    payoutAdjustments,
    capture,
    events,
    { record: vi.fn() },
    null,
    null,
    recorder,
    new UnappliedMoneyRefundHandler({
      transactionRunner: runner,
      reader: unapplied,
      paymentRefunds: refundLedger,
      recorder,
      chargeRefunds,
    }),
    null,
    refundLedger,
    undefined,
    null,
    chargeRefunds,
  );
  const refundWebhookDeps = {
    transactionRunner: runner,
    paymentWebhookLookup: new DrizzlePaymentWebhookLookupReader(db),
    payments,
    payoutRepository: payouts,
    paymentRefunds: refundLedger,
    payoutAdjustments,
    paymentCapture: capture,
    domainEventSink: events,
    unappliedMoney: recorder,
    paymentEligibility: null,
    chargeRefunds,
  } as unknown as StripePaymentWebhookDeps;
  const createRefund = vi.fn();
  const blockedDeps = {
    payments,
    paymentRefunds: refundLedger,
    transactionRunner: runner,
    domainEventSink: events,
    stripePayments: { isConfigured: () => true, createRefund },
  } as unknown as Parameters<typeof refundBlockedCapture>[0];
  const blockedItems = async () =>
    (await new DrizzleAdminWorkItemsReader(db).listBlockedCaptures(500)).filter(
      (i) => i.sourceId === oldPaymentId,
    );
  const service = new BidReinvoiceService({
    reader: new DrizzleBidReinvoiceReader(db),
    repository: new DrizzleBidReinvoiceRepository(db, {
      captureInTransaction: async (late) => {
        // A seam for the ordering case: the re-invoice holds every lock it took, with the new
        // payment inserted and not committed, until the case lets it go.
        if (gate) {
          gate.reached();
          await gate.proceed;
        }
        return capture.captureInTransaction({
          tx: late.tx,
          paymentId: late.paymentId,
          via: "admin_manual",
          stripePaymentIntentId: late.stripePaymentIntentId,
          stripeChargeId: late.stripeChargeId,
          actorUserId: late.actorUserId,
          buyerReceipt: "each",
        });
      },
    }),
    settings: accounting.settingReader,
    atg: { soldOnAtg: async () => false },
    place: { check: async () => ({ ok: true }) },
    moneyPause: { assertNotPaused: async () => {} },
    // The hold check every capture makes: nothing is held unless a case says so.
    captureGate: { captureBlock: async () => captureBlock },
    // Stripe's refunds, read before the transaction: what the buyer was refunded is never applied.
    chargeRefunds,
    now: () => new Date("2026-12-22T10:00:00Z"),
  });
  let captureBlock: PaymentCaptureBlock | null = null;

  let gate: { reached: () => void; proceed: Promise<void> } | null = null;
  const run = randomUUID().slice(0, 8);
  const staffId = `lm-staff-${run}`;
  const buyerId = `lm-buyer-${run}`;
  const buyerEntity = randomUUID();
  const sellerEntity = randomUUID();
  const lotId = randomUUID();
  let invoiceId = "";
  let oldPaymentId = "";
  const pi = `pi_late_${run}`;
  const charge = `ch_late_${run}`;
  let release: (() => Promise<void>) | undefined;
  /** Lots of the extra sales the later cases seed. */
  const extraLots: string[] = [];
  /** What the first case raised, for the buyer's page after it. */
  let reinvoiced: { newInvoiceId: string; newPaymentId: string } | null = null;

  const stripeEvent = () => ({ id: `evt_lm_${run}_${randomUUID()}` }) as unknown as Stripe.Event;
  const succeeded = () =>
    ({
      id: pi,
      amount: 120_000,
      amount_received: 120_000,
      currency: "gbp",
      metadata: { paymentId: oldPaymentId },
      latest_charge: charge,
    }) as unknown as Stripe.PaymentIntent;

  /** One defaulted sale: its lot, cancelled invoice and credit note, closed payment and default. */
  let contactRegistered = false;
  async function seedSale(lotId: string, tag: string) {
    // The sale as a default leaves it: ended, no buyer, the invoice cancelled, the payment closed.
    await db.insert(lot).values({
      id: lotId,
      title: "Harbour at dusk",
      images: [],
      auctionType: "english",
      startingPrice: "100.00",
      currentPrice: "1000.00",
      minBidIncrement: "10.00",
      startTime: new Date("2026-10-01T10:00:00Z"),
      endTime: new Date("2026-10-10T10:00:00Z"),
      status: "ended",
      sellerLegalEntityId: sellerEntity,
      winnerId: null,
      buyerLegalEntityId: null,
    });
    await db
      .insert(bid)
      .values({ lotId, bidderId: buyerId, buyerLegalEntityId: buyerEntity, amount: "1000.00" });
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
        number: `INV-${tag}`,
        voidedAt: new Date("2026-10-20T10:00:00Z"),
      })
      .returning();
    const invoiceId = invoice?.id as string;
    await db.insert(bidInvoiceLine).values([
      { invoiceId, position: 1, kind: "hammer", label: "Hammer price", amountPence: 100_000 },
      {
        invoiceId,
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
        status: "cancelled",
        invoiceId,
      })
      .returning();
    const oldPaymentId = paid?.id as string;
    await db.insert(saleSellerTerms).values({
      paymentId: oldPaymentId,
      lotId,
      sellerLegalEntityId: sellerEntity,
      basis: "lax_owned",
      hammerPence: 100_000,
      premiumPence: 20_000,
      ruleVersion: "test-1",
    });
    await db.insert(buyerDefault).values({
      lotId,
      paymentId: oldPaymentId,
      buyerId,
      buyerLegalEntityId: buyerEntity,
      sellerLegalEntityId: sellerEntity,
      hammerPrice: "1000.00",
      wonAt: new Date("2026-10-10T10:00:00Z"),
      reason: "No payment",
      outcome: "returned_to_inventory",
      actorUserId: staffId,
    });
    await db.insert(lotFulfilment).values({ lotId, paymentId: oldPaymentId, status: "cancelled" });

    // The credit note that cancelled the invoice, issued in the books.
    const contact = must(
      buildContact({
        product: "bid",
        sourceId: buyerEntity.replaceAll("-", ""),
        name: "Late payer",
        email: null,
      }),
    );
    const booked = must(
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
    for (const document of contactRegistered ? [booked] : [contact, booked]) {
      await accounting.registry.register({ document, sourceEventRef: `test:${randomUUID()}` });
    }
    contactRegistered = true;
    const note = must(
      buildCreditNoteFor(booked, {
        sourceId: `dft-${invoiceId.toLowerCase()}`,
        issuedOn: "2026-10-20",
        buckets: {
          paidGoodsPence: 120_000,
          paidDeliveryPence: 0,
          refundedGoodsPence: 0,
          refundedDeliveryPence: 0,
        },
        request: { goodsPence: 120_000, deliveryPence: 0 },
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
    return { invoiceId, oldPaymentId };
  }

  beforeAll(async () => {
    // The accounting integration files share the switch and the document queue: take turns.
    const pool = (
      db as unknown as {
        $client: {
          connect(): Promise<{
            query(t: string, v?: unknown[]): Promise<unknown>;
            release(): void;
          }>;
          end(): Promise<void>;
        };
      }
    ).$client;
    const lock = await pool.connect();
    await lock.query("select pg_advisory_lock(hashtext($1))", [LOCK_NAME]);
    release = async () => {
      await lock.query("select pg_advisory_unlock(hashtext($1))", [LOCK_NAME]);
      lock.release();
    };
    await db.execute(sql`
      insert into accounting_source_setting (product, xero_mode, books_mode) values
        ('bid', 'off', 'dry_run'), ('shop', 'off', 'off'), ('lax_art', 'off', 'off')
      on conflict (product) do update
        set xero_mode = excluded.xero_mode, books_mode = excluded.books_mode`);

    const now = new Date();
    finance.userId = staffId;
    await seedIdentityUserFixtures(db, [
      { id: staffId, name: "Finance", email: `${staffId}@integration.test` },
      { id: buyerId, name: "Buyer", email: `${buyerId}@integration.test` },
    ]);
    await db.insert(bidIdentityDirectory).values(
      [staffId, buyerId].map((id) => ({
        subjectId: id,
        email: `${id}@integration.test`,
        name: id,
        identityCreatedAt: now,
      })),
    );
    await db.insert(legalEntity).values(
      [
        [buyerEntity, "individual", "private_collector"],
        [sellerEntity, "organisation", "gallery"],
      ].map(([id, kind, subkind]) => ({
        id: id as string,
        displayName: `Entity ${(id as string).slice(0, 4)}`,
        kind: kind as "individual",
        subkind: subkind as "private_collector",
        createdByUserId: staffId,
        status: "approved" as const,
      })),
    );
    const first = await seedSale(lotId, run);
    invoiceId = first.invoiceId;
    oldPaymentId = first.oldPaymentId;
  });

  afterAll(async () => {
    for (const saleLotId of [lotId, ...extraLots]) {
      const ids = (
        await db.select({ id: payment.id }).from(payment).where(eq(payment.lotId, saleLotId))
      ).map((r) => r.id);
      const invoices = (
        await db
          .select({ id: bidInvoice.id })
          .from(bidInvoice)
          .where(eq(bidInvoice.lotId, saleLotId))
      ).map((r) => r.id);
      const related = [...ids, ...invoices];
      if (related.length > 0) {
        await db.delete(domainEvent).where(inArray(domainEvent.aggregateId, related));
      }
      await db.delete(buyerDefault).where(eq(buyerDefault.lotId, saleLotId));
      await db.delete(lotFulfilment).where(eq(lotFulfilment.lotId, saleLotId));
      await db.delete(saleSellerTerms).where(eq(saleSellerTerms.lotId, saleLotId));
      if (ids.length > 0) {
        const payoutIds = (
          await db
            .select({ id: payoutLine.payoutId })
            .from(payoutLine)
            .where(inArray(payoutLine.paymentId, ids))
        )
          .map((r) => r.id)
          .filter((id): id is string => id !== null);
        await db.delete(payoutLine).where(inArray(payoutLine.paymentId, ids));
        if (payoutIds.length > 0) await db.delete(payout).where(inArray(payout.id, payoutIds));
      }
      if (ids.length > 0)
        await db.delete(paymentRefund).where(inArray(paymentRefund.paymentId, ids));
      await db.delete(payment).where(eq(payment.lotId, saleLotId));
      await db
        .delete(bidInvoice)
        .where(and(eq(bidInvoice.lotId, saleLotId), sql`follows_invoice_id is not null`));
      await db.delete(bidInvoice).where(eq(bidInvoice.lotId, saleLotId));
      await db.delete(bid).where(eq(bid.lotId, saleLotId));
      await db.delete(lot).where(eq(lot.id, saleLotId));
    }
    await db
      .delete(processedStripeEvents)
      .where(like(processedStripeEvents.eventId, `evt_lm_${run}_%`));
    await db.delete(legalEntity).where(inArray(legalEntity.id, [buyerEntity, sellerEntity]));
    await db.delete(bidUserProfile).where(inArray(bidUserProfile.userId, [staffId, buyerId]));
    await db
      .delete(bidIdentityDirectory)
      .where(inArray(bidIdentityDirectory.subjectId, [staffId, buyerId]));
    await deleteIdentityUserFixtures(db, [staffId, buyerId]);
    await db.execute(sql`
      update accounting_source_setting
         set xero_mode = case product when 'bid' then 'live' else 'off' end, books_mode = 'off'`);
    await release?.();
    await closeDb(db);
  });

  it("refuses late money of the wrong amount through the webhook: the buyer is not asked to pay again", async () => {
    // The webhook checks the amount before the status, so this is kept as amount_mismatch.
    const resolve = async (key: string, intent: string) =>
      db.insert(domainEvent).values({
        aggregateType: "payment",
        aggregateId: oldPaymentId,
        eventType: "payment.unapplied_money_resolved",
        producer: "apps/api",
        payload: { dedupeKey: key, via: "charge_refunded", stripeChargeId: `ch_${intent}` },
        schemaVersion: 1,
      });
    for (const [amount, code] of [
      [130_000, "late_money_overpaid"],
      [60_000, "late_money_part_paid"],
    ] as const) {
      const intent = `pi_mm_${amount}_${run}`;
      const taken = await webhook.handle(stripeEvent(), {
        ...succeeded(),
        id: intent,
        amount,
        amount_received: amount,
        latest_charge: `ch_${intent}`,
      } as unknown as Stripe.PaymentIntent);
      expect(taken).toMatchObject({ action: "unapplied_money_recorded" });
      expect(await unapplied.listOpen({ paymentIntentId: intent, limit: 5 })).toHaveLength(1);
      const mismatch = await unapplied.listOpen({ paymentIntentId: intent, limit: 5 });
      expect(mismatch[0]?.reason).toBe("amount_mismatch");

      const status = (await service.status(finance, invoiceId))._unsafeUnwrap();
      expect(status).toMatchObject({ state: "not_available", code });
      const refused = await service.reinvoice(finance, invoiceId, { reason: "Wrong amount" });
      expect(refused._unsafeUnwrapErr()).toMatchObject({ status: 409, code });
      expect(
        await db.select().from(bidInvoice).where(eq(bidInvoice.followsInvoiceId, invoiceId)),
      ).toEqual([]);
      await resolve(`amount_mismatch:${intent}`, intent);
      expect(await unapplied.listOpen({ paymentIntentId: intent, limit: 5 })).toEqual([]);
    }
  });

  it("default, cancelled, late payment succeeds, re-invoice: the new invoice is paid and nothing is charged twice", async () => {
    // The buyer's card payment for the cancelled invoice goes through: kept, never applied.
    const taken = await webhook.handle(stripeEvent(), succeeded());
    expect(taken).toMatchObject({ action: "payment_intent_succeeded_terminal_blocked" });
    expect(await unapplied.listOpen({ paymentIntentId: pi, limit: 5 })).toHaveLength(1);
    const [stillCancelled] = await db.select().from(payment).where(eq(payment.id, oldPaymentId));
    expect(stillCancelled?.status).toBe("cancelled");

    // The closed-payment item is in finance's inbox while the money is unapplied.
    expect(await blockedItems()).toHaveLength(1);

    // The card says what it will do before anyone confirms.
    const status = (await service.status(finance, invoiceId))._unsafeUnwrap();
    expect(status).toMatchObject({ state: "available", lateMoneyMinor: 120_000 });

    const result = (
      await service.reinvoice(finance, invoiceId, { reason: "Paid the day after the default" })
    )._unsafeUnwrap();
    expect(result).toMatchObject({ lotId, totalMinor: 120_000, paid: true });

    // The new invoice follows the cancelled one, and its payment is captured from that charge.
    const [created] = await db
      .select()
      .from(bidInvoice)
      .where(eq(bidInvoice.id, result.newInvoiceId));
    expect(created).toMatchObject({ followsInvoiceId: invoiceId, voidedAt: null });
    const [fresh] = await db
      .select()
      .from(payment)
      .where(eq(payment.invoiceId, result.newInvoiceId));
    expect(fresh).toMatchObject({
      status: "captured",
      stripePaymentIntentId: pi,
      stripeChargeId: charge,
    });

    // No new pending charge: every payment for the lot is the cancelled one or the captured one.
    const all = await db.select().from(payment).where(eq(payment.lotId, lotId));
    expect(all.map((p) => p.status).sort()).toEqual(["cancelled", "captured"]);

    // The finance task is closed, by the capture.
    expect(await unapplied.listOpen({ paymentIntentId: pi, limit: 5 })).toEqual([]);
    const resolved = await db
      .select()
      .from(domainEvent)
      .where(eq(domainEvent.eventType, "payment.unapplied_money_resolved"));
    expect(
      resolved.filter(
        (e) => (e.payload as { dedupeKey?: string }).dedupeKey === `invoice_cancelled:${pi}`,
      ),
    ).toHaveLength(1);

    // The books and the seller's payout follow from one payment.captured, for the new payment.
    const capturedEvents = await db
      .select()
      .from(domainEvent)
      .where(
        and(
          eq(domainEvent.eventType, "payment.captured"),
          inArray(
            domainEvent.aggregateId,
            all.map((p) => p.id),
          ),
        ),
      );
    expect(capturedEvents.map((e) => e.aggregateId)).toEqual([fresh?.id]);
    expect(capturedEvents[0]?.payload).toMatchObject({
      lotId,
      amountCents: 120_000,
      stripeChargeId: charge,
    });
    const payable = await db
      .select({ id: payment.id })
      .from(payment)
      .where(and(eq(payment.lotId, lotId), eq(payment.status, "captured")));
    expect(payable).toHaveLength(1);

    // The sale is the buyer's again, at the invoiced price.
    const [lotRow] = await db.select().from(lot).where(eq(lot.id, lotId));
    expect(lotRow).toMatchObject({ winnerId: buyerId, buyerLegalEntityId: buyerEntity });
    expect(Number(lotRow?.currentPrice)).toBe(1000);

    // The money now pays the new invoice: the closed-payment item is gone, and refunding the
    // charge from it is refused, so the new invoice is never left unpaid.
    expect(await blockedItems()).toEqual([]);
    const refund = await refundBlockedCapture(
      blockedDeps,
      staffId,
      "staff",
      oldPaymentId,
      ["finance"],
      "Refund it",
    );
    expect(refund._unsafeUnwrapErr()).toMatchObject({
      status: 409,
      message: "This money now pays the new invoice. Check that the refund shows on that invoice.",
    });
    expect(createRefund).not.toHaveBeenCalled();
    const [stillClosed] = await db.select().from(payment).where(eq(payment.id, oldPaymentId));
    expect(stillClosed?.status).toBe("cancelled");

    // Nothing is paid twice: a second request, with a new key, is refused as already done...
    const again = await service.reinvoice(finance, invoiceId, { reason: "Again" });
    expect(again._unsafeUnwrapErr()).toMatchObject({ status: 409, code: "already_followed" });
    // ...and the same payment arriving again records no second task and captures nothing.
    await webhook.handle(stripeEvent(), succeeded());
    expect(await unapplied.listOpen({ paymentIntentId: pi, limit: 5 })).toEqual([]);
    const afterReplay = await db
      .select()
      .from(domainEvent)
      .where(
        and(
          eq(domainEvent.eventType, "payment.captured"),
          inArray(
            domainEvent.aggregateId,
            all.map((p) => p.id),
          ),
        ),
      );
    expect(afterReplay).toHaveLength(1);
    expect((await service.status(finance, invoiceId))._unsafeUnwrap()).toMatchObject({
      state: "done",
      newInvoiceId: result.newInvoiceId,
    });
    reinvoiced = { newInvoiceId: result.newInvoiceId, newPaymentId: fresh?.id as string };
  });

  it("the buyer's purchase page resolves to the new invoice and lists the old one once, as replaced", async () => {
    if (!reinvoiced) throw new Error("the first case raises the invoice");
    // The books are aimed live: the cancelled invoice and its credit note were issued there, with
    // LAX's copy of each, as they would be for a real sale.
    await db.execute(
      sql`update accounting_source_setting set books_mode = 'live' where product = 'bid'`,
    );
    const contact = must(
      buildContact({
        product: "bid",
        sourceId: buyerEntity.replaceAll("-", ""),
        name: "Late payer",
        email: null,
      }),
    );
    const booked = must(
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
    const note = must(
      buildCreditNoteFor(booked, {
        sourceId: `dft-${invoiceId.toLowerCase()}`,
        issuedOn: "2026-10-20",
        buckets: {
          paidGoodsPence: 120_000,
          paidDeliveryPence: 0,
          refundedGoodsPence: 0,
          refundedDeliveryPence: 0,
        },
        request: { goodsPence: 120_000, deliveryPence: 0 },
        priorCredits: [],
      }),
    );
    const liveIds: string[] = [];
    for (const [document, number] of [
      [contact, null],
      [booked, "INV-OLD-1"],
      [note, "CN-OLD-1"],
    ] as const) {
      const registered = must(
        await accounting.registry.register({ document, sourceEventRef: `live:${randomUUID()}` }),
      );
      const row = registered.stored;
      await db.execute(sql`
        update accounting_document
           set state = 'issued', provider = 'books', attempts = 1,
               lease_token = null, lease_expires_at = null,
               provider_id = ${`live-${row.id}`}, provider_number = ${number ?? "CONTACT"}
         where id = ${row.id}`);
      if (number) {
        await db.insert(accountingDocumentCopy).values({
          documentId: row.id,
          storageKey: `accounting/test/${run}/${number}.pdf`,
          byteSize: 1_000,
          sha256: "0".repeat(64),
          rehearsal: false,
        });
      }
      liveIds.push(row.id);
    }

    const candidates = new PurchaseCandidateReader({
      reader: new DrizzleAccountPurchaseFactsReader(db),
      flags: new DrizzlePaySeveralInvoiceFlagsReader(db),
      now: () => new Date("2026-12-22T12:00:00Z"),
    });
    const invoices = new DrizzleBidInvoiceRepository(db);
    const actor = { userId: buyerId, legalEntityId: buyerEntity, role: "owner" as const };

    // The page's purchase is the new payment, on the new invoice; the cancelled one is not it.
    const {
      entries: [entry],
    } = await candidates.read(actor, false, [lotId]);
    expect(entry?.row?.payment?.id).toBe(reinvoiced.newPaymentId);
    const found = (await invoices.findByPaymentIds([reinvoiced.newPaymentId])).get(
      reinvoiced.newPaymentId,
    );
    expect(found).toMatchObject({ id: reinvoiced.newInvoiceId, followsInvoiceId: invoiceId });

    const card = (
      await new PurchaseInvoiceBooksService({
        candidates,
        invoices,
        books: new DrizzleBidInvoiceBooksReader(db, {
          now: () => new Date("2026-12-22T12:00:00Z"),
        }),
        settings: accounting.settingReader,
        storage: { getObjectBytes: async () => Buffer.from("%PDF") },
        now: () => new Date("2026-12-22T12:00:00Z"),
      }).card(actor, lotId)
    )._unsafeUnwrap();
    expect(card.totalPence).toBe(120_000);
    // The old invoice is listed once, as replaced, with the credit note that cancelled it.
    expect(card.replaces).toEqual({
      number: "INV-OLD-1",
      cancelledAt: "2026-10-20T10:00:00.000Z",
      creditNotes: [
        expect.objectContaining({ number: "CN-OLD-1", grossPence: 120_000, kind: "default" }),
      ],
    });
    // It is not also a credit note of the new invoice's own.
    expect(card.creditNotes).toEqual([]);
  });

  it("a refund of the late charge refunds the new payment, not the cancelled one named in its metadata", async () => {
    if (!reinvoiced) throw new Error("the first case raises the invoice");
    chargeRefunds.show(charge, 120_000);
    // The seller was paid for the new payment (what the payment.captured follow-up produces), so
    // the refund has a payout to claw back from.
    const [sellerPayout] = await db
      .insert(payout)
      .values({
        legalEntityId: sellerEntity,
        periodStart: new Date("2026-12-01T00:00:00Z"),
        periodEnd: new Date("2026-12-02T00:00:00Z"),
        grossAmount: "1200.00",
        platformFee: "0.00",
        stripeFee: "0.00",
        netAmount: "1200.00",
        currency: "GBP",
        status: "paid",
      })
      .returning({ id: payout.id });
    if (!sellerPayout) throw new Error("payout was not stored");
    await db.insert(payoutLine).values({
      payoutId: sellerPayout.id,
      paymentId: reinvoiced.newPaymentId,
      amount: "1200.00",
      kind: "sale",
      note: "Sale",
      sourceEventId: `lm-sale-${run}`,
    });
    const refundEventId = `evt_lm_${run}_${randomUUID()}`;
    const result = await handleChargeRefunded(
      refundWebhookDeps,
      { id: refundEventId } as unknown as Stripe.Event,
      {
        id: charge,
        amount: 120_000,
        amount_refunded: 120_000,
        currency: "gbp",
        payment_intent: pi,
        // The charge was opened for the payment the default cancelled.
        metadata: { paymentId: oldPaymentId },
      } as unknown as Stripe.Charge,
    );
    expect(result).toMatchObject({ processed: true, action: expect.stringMatching(/refund/) });
    const [fresh] = await db.select().from(payment).where(eq(payment.id, reinvoiced.newPaymentId));
    const [old] = await db.select().from(payment).where(eq(payment.id, oldPaymentId));
    expect(fresh?.status).toBe("refunded");
    expect(old?.status).toBe("cancelled");
    const refunds = await db
      .select({ paymentId: paymentRefund.paymentId, amount: paymentRefund.amountPence })
      .from(paymentRefund)
      .where(inArray(paymentRefund.paymentId, [reinvoiced.newPaymentId, oldPaymentId]));
    expect(refunds).toEqual([{ paymentId: reinvoiced.newPaymentId, amount: 120_000 }]);
    const refunded = await db
      .select({ aggregateId: domainEvent.aggregateId })
      .from(domainEvent)
      .where(
        and(
          eq(domainEvent.eventType, "payment.refunded"),
          inArray(domainEvent.aggregateId, [reinvoiced.newPaymentId, oldPaymentId]),
        ),
      );
    expect(refunded.map((e) => e.aggregateId)).toEqual([reinvoiced.newPaymentId]);

    // The seller is charged back for the new payment only: one refund line, the full amount, and
    // nothing against the cancelled payment.
    const lines = await db
      .select({
        paymentId: payoutLine.paymentId,
        kind: payoutLine.kind,
        amount: payoutLine.amount,
        sourceEventId: payoutLine.sourceEventId,
      })
      .from(payoutLine)
      .where(
        and(
          inArray(payoutLine.paymentId, [reinvoiced.newPaymentId, oldPaymentId]),
          eq(payoutLine.kind, "refund"),
        ),
      );
    expect(lines).toEqual([
      {
        paymentId: reinvoiced.newPaymentId,
        kind: "refund",
        amount: "-1200.00",
        sourceEventId: refundEventId,
      },
    ]);
  });

  /** A defaulted sale whose late payment was taken on the closed payment: its money is an open task. */
  async function lateSale() {
    const tag = randomUUID().slice(0, 8);
    const saleLotId = randomUUID();
    extraLots.push(saleLotId);
    const sale = await seedSale(saleLotId, tag);
    const saleCharge = `ch_late_${tag}`;
    const intent = {
      id: `pi_late_${tag}`,
      amount: 120_000,
      amount_received: 120_000,
      currency: "gbp",
      metadata: { paymentId: sale.oldPaymentId },
      latest_charge: saleCharge,
    } as unknown as Stripe.PaymentIntent;
    await webhook.handle(stripeEvent(), intent);
    return { ...sale, lotId: saleLotId, intentId: intent.id, charge: saleCharge };
  }

  const refundedCharge = (sale: { charge: string; intentId: string; oldPaymentId: string }) =>
    ({
      id: sale.charge,
      amount: 120_000,
      amount_refunded: 120_000,
      currency: "gbp",
      payment_intent: sale.intentId,
      // The charge was opened for the payment the default cancelled.
      metadata: { paymentId: sale.oldPaymentId },
    }) as unknown as Stripe.Charge;

  /** What the refund left on the payments of one sale: the refund records and the seller's lines. */
  async function refundsOf(paymentIds: string[]) {
    return {
      records: await db
        .select({ paymentId: paymentRefund.paymentId, amount: paymentRefund.amountPence })
        .from(paymentRefund)
        .where(inArray(paymentRefund.paymentId, paymentIds)),
      lines: await db
        .select({
          paymentId: payoutLine.paymentId,
          amount: payoutLine.amount,
          sourceEventId: payoutLine.sourceEventId,
        })
        .from(payoutLine)
        .where(and(inArray(payoutLine.paymentId, paymentIds), eq(payoutLine.kind, "refund"))),
    };
  }

  /** The seller was paid for a payment, so a refund of it has a payout to be charged back from. */
  async function paySeller(paymentId: string) {
    const [sellerPayout] = await db
      .insert(payout)
      .values({
        legalEntityId: sellerEntity,
        periodStart: new Date("2026-12-01T00:00:00Z"),
        periodEnd: new Date("2026-12-02T00:00:00Z"),
        grossAmount: "1200.00",
        platformFee: "0.00",
        stripeFee: "0.00",
        netAmount: "1200.00",
        currency: "GBP",
        status: "paid",
      })
      .returning({ id: payout.id });
    if (!sellerPayout) throw new Error("payout was not stored");
    await db.insert(payoutLine).values({
      payoutId: sellerPayout.id,
      paymentId,
      amount: "1200.00",
      kind: "sale",
      note: "Sale",
      sourceEventId: `lm-sale-${paymentId}`,
    });
  }

  it("charge.refunded through the webhook service after a re-invoice refunds the new payment and charges the seller back", async () => {
    const sale = await lateSale();
    const result = (
      await service.reinvoice(finance, sale.invoiceId, { reason: "Paid the day after" })
    )._unsafeUnwrap();
    const [fresh] = await db
      .select()
      .from(payment)
      .where(eq(payment.invoiceId, result.newInvoiceId));
    const newPaymentId = fresh?.id as string;
    await paySeller(newPaymentId);

    chargeRefunds.show(sale.charge, 120_000);
    const eventId = `evt_lm_${run}_${randomUUID()}`;
    const handled = await webhooks.handleChargeRefunded(
      { id: eventId } as unknown as Stripe.Event,
      refundedCharge(sale),
    );
    // The invoice's refund, not finance returning unapplied money.
    expect(handled).toMatchObject({ processed: true, action: "refund_received" });

    const [after] = await db.select().from(payment).where(eq(payment.id, newPaymentId));
    const [old] = await db.select().from(payment).where(eq(payment.id, sale.oldPaymentId));
    expect(after?.status).toBe("refunded");
    expect(old?.status).toBe("cancelled");
    expect(await refundsOf([newPaymentId, sale.oldPaymentId])).toEqual({
      records: [{ paymentId: newPaymentId, amount: 120_000 }],
      lines: [{ paymentId: newPaymentId, amount: "-1200.00", sourceEventId: eventId }],
    });
  });

  it("charge.refunded handled while the re-invoice holds its locks waits for it, then records the refund and clawback on the new payment", async () => {
    const sale = await lateSale();
    let reached: () => void = () => {};
    let proceed: () => void = () => {};
    const atGate = new Promise<void>((resolve) => {
      reached = resolve;
    });
    gate = {
      reached,
      proceed: new Promise<void>((resolve) => {
        proceed = resolve;
      }),
    };
    // The seller is paid for the new payment as soon as it exists: the first thing the invoice's
    // refund path does is read Stripe's refunds, which is after the re-invoice has committed.
    const realList = chargeRefunds.listChargeRefunds.bind(chargeRefunds);
    let reads = 0;
    chargeRefunds.listChargeRefunds = async (chargeId) => {
      reads += 1;
      // The first read is the re-invoice's own, before its transaction; the second is the
      // unapplied-money handler's, before it takes any lock.
      if (reads === 3) {
        const [captured] = await db
          .select({ id: payment.id })
          .from(payment)
          .where(and(eq(payment.lotId, sale.lotId), eq(payment.status, "captured")));
        if (!captured) throw new Error("the refund path ran before the re-invoice committed");
        await paySeller(captured.id);
      }
      return realList(chargeId);
    };
    try {
      // Re-invoice on its own connection: the old payment is locked, the new one inserted, and
      // nothing is committed.
      const raising = service.reinvoice(finance, sale.invoiceId, { reason: "Paid the day after" });
      await atGate;
      // The refund reaches Stripe after the re-invoice read Stripe's refunds.
      chargeRefunds.show(sale.charge, 120_000);
      expect(
        await unapplied.isChargeOfPaidInvoice({
          chargeId: sale.charge,
          paymentIntentId: sale.intentId,
        }),
      ).toBe(false);

      const eventId = `evt_lm_${run}_${randomUUID()}`;
      let settled = false;
      const handling = webhooks
        .handleChargeRefunded({ id: eventId } as unknown as Stripe.Event, refundedCharge(sale))
        .finally(() => {
          settled = true;
        });
      // The refund event must wait for the re-invoice's locks, not claim the money as unapplied.
      await new Promise((resolve) => setTimeout(resolve, 750));
      expect(settled).toBe(false);
      const [claimed] = await db
        .select({ id: processedStripeEvents.eventId })
        .from(processedStripeEvents)
        .where(eq(processedStripeEvents.eventId, eventId));
      expect(claimed).toBeUndefined();

      proceed();
      const result = (await raising)._unsafeUnwrap();
      const [fresh] = await db
        .select()
        .from(payment)
        .where(eq(payment.invoiceId, result.newInvoiceId));
      const newPaymentId = fresh?.id as string;
      expect(fresh).toMatchObject({ status: "captured", stripeChargeId: sale.charge });

      const handled = await handling;
      expect(handled).toMatchObject({ processed: true, action: "refund_received" });
      const [after] = await db.select().from(payment).where(eq(payment.id, newPaymentId));
      expect(after?.status).toBe("refunded");
      const refunds = await refundsOf([newPaymentId, sale.oldPaymentId]);
      expect(refunds.records).toEqual([{ paymentId: newPaymentId, amount: 120_000 }]);
      expect(refunds.lines).toEqual([
        { paymentId: newPaymentId, amount: "-1200.00", sourceEventId: eventId },
      ]);
    } finally {
      chargeRefunds.listChargeRefunds = realList;
      proceed();
      gate = null;
    }
  });

  const partRefundedCharge = (sale: { charge: string; intentId: string; oldPaymentId: string }) =>
    ({ ...refundedCharge(sale), amount_refunded: 50_000 }) as unknown as Stripe.Charge;
  const seenFor = async (key: string) =>
    (
      await db.execute<{ n: string }>(sql`
        select count(*)::text as n from domain_events
         where event_type = 'payment.unapplied_money_refund_seen' and payload->>'dedupeKey' = ${key}`)
    ).rows[0]?.n;
  const noNewInvoice = async (invoiceId: string) =>
    expect(
      await db.select().from(bidInvoice).where(eq(bidInvoice.followsInvoiceId, invoiceId)),
    ).toHaveLength(0);

  it("refuses money that is on hold (an AML hold) on the card and in the action, and raises nothing", async () => {
    const sale = await lateSale();
    captureBlock = { kind: "held", reason: "aml_hold" };
    try {
      const status = (await service.status(finance, sale.invoiceId))._unsafeUnwrap();
      expect(status).toMatchObject({
        state: "not_available",
        code: "late_money_held",
        reason: "This money is on hold. Clear the hold before re-invoicing.",
      });
      const refused = await service.reinvoice(finance, sale.invoiceId, { reason: "Paid late" });
      expect(refused._unsafeUnwrapErr()).toMatchObject({ status: 409, code: "late_money_held" });
      await noNewInvoice(sale.invoiceId);
      // Money of the same sale stays an open task, to clear the hold and try again.
      expect(await unapplied.listOpen({ paymentIntentId: sale.intentId, limit: 5 })).toHaveLength(
        1,
      );
    } finally {
      captureBlock = null;
    }
    const cleared = await service.reinvoice(finance, sale.invoiceId, { reason: "Hold cleared" });
    expect(cleared.isOk()).toBe(true);
  });

  it("a closed account is refused in its own words, not as a hold", async () => {
    const sale = await lateSale();
    captureBlock = { kind: "refused", reason: "organisation_closed" };
    try {
      expect(
        (await service.reinvoice(finance, sale.invoiceId, { reason: "Closed" }))._unsafeUnwrapErr(),
      ).toMatchObject({ code: "late_money_account_blocked" });
      expect((await service.status(finance, sale.invoiceId))._unsafeUnwrap()).toMatchObject({
        code: "late_money_account_blocked",
        reason:
          "This buyer's account cannot take payments. Refund the money from the payments page.",
      });
    } finally {
      captureBlock = null;
    }
  });

  it("a part refund the webhook saw first refuses the re-invoice: the money is not applied as a full payment", async () => {
    const sale = await lateSale();
    chargeRefunds.show(sale.charge, 50_000);
    const handled = await webhooks.handleChargeRefunded(stripeEvent(), partRefundedCharge(sale));
    expect(handled).toMatchObject({ processed: true, action: "unapplied_money_refunded" });
    // The task stays open, with a marker under its key.
    const open = await unapplied.listOpen({ paymentIntentId: sale.intentId, limit: 5 });
    expect(open).toHaveLength(1);
    expect(await seenFor(open[0]?.dedupeKey as string)).toBe("1");

    const status = (await service.status(finance, sale.invoiceId))._unsafeUnwrap();
    expect(status).toMatchObject({
      state: "not_available",
      code: "late_money_part_refunded",
      reason:
        "Some of this money was refunded. Refund the rest from the payments page, then re-invoice.",
    });
    const refused = await service.reinvoice(finance, sale.invoiceId, { reason: "Paid late" });
    expect(refused._unsafeUnwrapErr()).toMatchObject({
      status: 409,
      code: "late_money_part_refunded",
    });
    await noNewInvoice(sale.invoiceId);
    expect(await unapplied.listOpen({ paymentIntentId: sale.intentId, limit: 5 })).toHaveLength(1);
  });

  it("a full refund that is still pending is a refund seen too, and says to wait", async () => {
    const sale = await lateSale();
    // Stripe has the refund but it has not succeeded: nothing counted, nothing closed.
    chargeRefunds.show(sale.charge, 0);
    const pending = chargeRefunds.add({
      chargeId: sale.charge,
      amountPence: 120_000,
      status: "pending",
    });
    const handled = await webhooks.handleChargeRefunded(stripeEvent(), refundedCharge(sale));
    expect(handled).toMatchObject({ processed: true, reason: "refunded_in_part" });
    expect(await unapplied.listOpen({ paymentIntentId: sale.intentId, limit: 5 })).toHaveLength(1);
    expect((await service.status(finance, sale.invoiceId))._unsafeUnwrap()).toMatchObject({
      code: "late_money_refund_pending",
      reason: "A refund of this money is still pending. Wait until the refund has gone through.",
    });
    expect(
      (await service.reinvoice(finance, sale.invoiceId, { reason: "Pending" }))._unsafeUnwrapErr(),
    ).toMatchObject({ code: "late_money_refund_pending" });
    await noNewInvoice(sale.invoiceId);

    // Stripe then reports the refund failed: the marker no longer blocks, and the money is applied.
    chargeRefunds.setStatus(pending.id, "failed");
    const failed = await webhooks.handleChargeRefunded(stripeEvent(), refundedCharge(sale));
    expect(failed).toMatchObject({ processed: true, reason: "refunded_in_part" });
    expect((await service.status(finance, sale.invoiceId))._unsafeUnwrap()).toMatchObject({
      state: "available",
      lateMoneyMinor: 120_000,
    });
    const raised = (
      await service.reinvoice(finance, sale.invoiceId, { reason: "The refund failed" })
    )._unsafeUnwrap();
    expect(raised.paid).toBe(true);
    chargeRefunds.show(sale.charge, 0);
  });

  it("a refund Stripe lists but no webhook was handled for (it came before the payment that opened the task) still refuses", async () => {
    const sale = await lateSale();
    // No charge.refunded was handled for this task, so no marker exists under its key.
    const [task] = await unapplied.listOpen({ paymentIntentId: sale.intentId, limit: 5 });
    expect(await seenFor(task?.dedupeKey as string)).toBe("0");
    chargeRefunds.show(sale.charge, 50_000);
    // The card reads markers only, and still offers it; the action asks Stripe first.
    expect((await service.status(finance, sale.invoiceId))._unsafeUnwrap()).toMatchObject({
      state: "available",
    });
    expect(
      (
        await service.reinvoice(finance, sale.invoiceId, { reason: "Paid late" })
      )._unsafeUnwrapErr(),
    ).toMatchObject({ status: 409, code: "late_money_part_refunded" });
    await noNewInvoice(sale.invoiceId);
    chargeRefunds.show(sale.charge, 0);
    expect(await unapplied.listOpen({ paymentIntentId: sale.intentId, limit: 5 })).toHaveLength(1);
  });

  it("a charge that already shows a refund when its payment is reported gets the marker with the task", async () => {
    const tag = randomUUID().slice(0, 8);
    const saleLotId = randomUUID();
    extraLots.push(saleLotId);
    const sale = await seedSale(saleLotId, tag);
    const saleCharge = `ch_late_${tag}`;
    // The refund webhook came first (it found no task, so wrote nothing); then Stripe sends the
    // payment whole, its charge's refunds already listing the part refund as succeeded.
    chargeRefunds.show(saleCharge, 50_000);
    const intent = {
      id: `pi_late_${tag}`,
      amount: 120_000,
      amount_received: 120_000,
      currency: "gbp",
      metadata: { paymentId: sale.oldPaymentId },
      latest_charge: saleCharge,
    } as unknown as Stripe.PaymentIntent;
    await webhook.handle(stripeEvent(), intent);
    const [task] = await unapplied.listOpen({ paymentIntentId: intent.id, limit: 5 });
    expect(await seenFor(task?.dedupeKey as string)).toBe("1");
    expect((await service.status(finance, sale.invoiceId))._unsafeUnwrap()).toMatchObject({
      state: "not_available",
      code: "late_money_part_refunded",
    });
  });

  it("a part refund that arrives while the re-invoice holds its locks waits, then is the new invoice's refund and leaves no marker", async () => {
    const sale = await lateSale();
    let reached: () => void = () => {};
    let proceed: () => void = () => {};
    const atGate = new Promise<void>((resolve) => {
      reached = resolve;
    });
    gate = {
      reached,
      proceed: new Promise<void>((resolve) => {
        proceed = resolve;
      }),
    };
    try {
      const raising = service.reinvoice(finance, sale.invoiceId, { reason: "Paid the day after" });
      await atGate;
      // The refund reaches Stripe after the re-invoice read Stripe's refunds.
      chargeRefunds.show(sale.charge, 50_000);
      const eventId = `evt_lm_${run}_${randomUUID()}`;
      let settled = false;
      const handling = webhooks
        .handleChargeRefunded({ id: eventId } as unknown as Stripe.Event, partRefundedCharge(sale))
        .finally(() => {
          settled = true;
        });
      await new Promise((resolve) => setTimeout(resolve, 750));
      expect(settled).toBe(false);

      proceed();
      const result = (await raising)._unsafeUnwrap();
      expect(result.paid).toBe(true);
      const handled = await handling;
      // The money was applied first: the part refund is the new invoice's, not a marker on a task.
      expect(handled).toMatchObject({ processed: true, action: "refund_received" });
      const [fresh] = await db
        .select()
        .from(payment)
        .where(eq(payment.invoiceId, result.newInvoiceId));
      const refunds = await refundsOf([fresh?.id as string, sale.oldPaymentId]);
      expect(refunds.records).toEqual([{ paymentId: fresh?.id, amount: 50_000 }]);
      expect(
        (
          await db.execute<{ n: string }>(sql`
            select count(*)::text as n from domain_events
             where event_type = 'payment.unapplied_money_refund_seen'
               and aggregate_id = ${sale.oldPaymentId}`)
        ).rows[0]?.n,
      ).toBe("0");
    } finally {
      proceed();
      gate = null;
    }
  });

  /** A second payment taken on the same closed payment: another intent, another charge, another task. */
  async function secondCharge(sale: { oldPaymentId: string }) {
    const tag = randomUUID().slice(0, 8);
    const second = {
      id: `pi_second_${tag}`,
      amount: 120_000,
      amount_received: 120_000,
      currency: "gbp",
      metadata: { paymentId: sale.oldPaymentId },
      latest_charge: `ch_second_${tag}`,
    } as unknown as Stripe.PaymentIntent;
    await webhook.handle(stripeEvent(), second);
    return { intentId: second.id, charge: `ch_second_${tag}`, oldPaymentId: sale.oldPaymentId };
  }

  it("finance refunds the blocked capture as the card advises; once the refund has gone through the sale can be re-invoiced with nothing applied", async () => {
    const sale = await lateSale();
    createRefund.mockResolvedValueOnce({ kind: "created", refundId: `re_${sale.charge}` });
    const refunded = await refundBlockedCapture(
      blockedDeps,
      staffId,
      "staff",
      sale.oldPaymentId,
      ["finance"],
      "Refund it",
    );
    expect(refunded.isOk()).toBe(true);
    const [old] = await db.select().from(payment).where(eq(payment.id, sale.oldPaymentId));
    expect(old?.status).toBe("refunded");

    // The refund is not final yet: its charge.refunded has not closed the finance task, and the
    // card and the action both wait.
    expect((await service.status(finance, sale.invoiceId))._unsafeUnwrap()).toMatchObject({
      state: "not_available",
      code: "late_money_refund_open",
    });
    expect(
      (await service.reinvoice(finance, sale.invoiceId, { reason: "Too soon" }))._unsafeUnwrapErr(),
    ).toMatchObject({ status: 409, code: "late_money_refund_open" });
    await noNewInvoice(sale.invoiceId);

    // The refund webhook closes the finance task, never touching a new invoice (there is none yet).
    chargeRefunds.show(sale.charge, 120_000);
    const handled = await webhooks.handleChargeRefunded(stripeEvent(), refundedCharge(sale));
    expect(handled).toMatchObject({ processed: true, reason: "refunded_in_full" });
    expect(await unapplied.listOpen({ paymentIntentId: sale.intentId, limit: 5 })).toHaveLength(0);

    expect((await service.status(finance, sale.invoiceId))._unsafeUnwrap()).toMatchObject({
      state: "available",
      lateMoneyMinor: null,
    });
    const result = (
      await service.reinvoice(finance, sale.invoiceId, { reason: "Refunded, buyer pays again" })
    )._unsafeUnwrap();
    // Nothing is applied: the buyer pays the new invoice.
    expect(result.paid).toBe(false);
    const [fresh] = await db
      .select()
      .from(payment)
      .where(eq(payment.invoiceId, result.newInvoiceId));
    expect(fresh?.status).toBe("pending");
  });

  it("a buyer who paid twice: refunding one charge does not open the sale while LAX still holds the other", async () => {
    const sale = await lateSale();
    const second = await secondCharge(sale);
    createRefund.mockResolvedValueOnce({ kind: "created", refundId: `re_${sale.charge}` });
    expect(
      (
        await refundBlockedCapture(
          blockedDeps,
          staffId,
          "staff",
          sale.oldPaymentId,
          ["finance"],
          "Refund the first",
        )
      ).isOk(),
    ).toBe(true);
    // Whichever charge finance refunded, its webhook closes that task only.
    const refundedCharges = createRefund.mock.calls.at(-1)?.[0].chargeId as string;
    const refundedSale = refundedCharges === sale.charge ? sale : { ...sale, ...second };
    chargeRefunds.show(refundedSale.charge, 120_000);
    expect(
      await webhooks.handleChargeRefunded(stripeEvent(), refundedCharge(refundedSale)),
    ).toMatchObject({ processed: true, reason: "refunded_in_full" });
    const open = await unapplied.listOpen({ paymentId: sale.oldPaymentId, limit: 5 });
    expect(open).toHaveLength(1);

    expect((await service.status(finance, sale.invoiceId))._unsafeUnwrap()).toMatchObject({
      state: "not_available",
      code: "late_money_refund_open",
    });
    expect(
      (
        await service.reinvoice(finance, sale.invoiceId, { reason: "Other still held" })
      )._unsafeUnwrapErr(),
    ).toMatchObject({ status: 409, code: "late_money_refund_open" });
    await noNewInvoice(sale.invoiceId);

    // Refunding the other charge too closes the last task: only then is the sale free.
    const otherCharge = refundedSale === sale ? second : sale;
    chargeRefunds.show(otherCharge.charge, 120_000);
    expect(
      await webhooks.handleChargeRefunded(
        stripeEvent(),
        refundedCharge({ ...sale, ...otherCharge }),
      ),
    ).toMatchObject({ processed: true, reason: "refunded_in_full" });
    expect(await unapplied.listOpen({ paymentId: sale.oldPaymentId, limit: 5 })).toHaveLength(0);
    expect(
      (await service.reinvoice(finance, sale.invoiceId, { reason: "Both refunded" })).isOk(),
    ).toBe(true);
  });
});
