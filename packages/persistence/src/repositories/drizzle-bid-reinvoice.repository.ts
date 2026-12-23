import {
  type ReinvoiceFacts,
  type ReinvoiceLotStanding,
  type ReinvoiceRepositoryRefusalCode,
  type ReinvoiceStoredRefusalCode,
  checkReinvoice,
  lateMoneyBlockCode,
  laxReference,
  planReinvoiceAfterCreditNote,
  reinvoiceKey,
} from "@auction/accounting-domain";
import type { Database } from "@auction/db";
import {
  bid,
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
} from "@auction/db/schema";
import { UNAPPLIED_MONEY_LATE_AFTER_CANCEL, unappliedRefundStanding } from "@auction/domain";
import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type {
  IBidReinvoiceReader,
  IBidReinvoiceRepository,
  IReinvoiceLateMoneyCapture,
  IReinvoiceReaders,
  ReinvoiceBooksMode,
  ReinvoiceInput,
  ReinvoiceLateMoney,
  ReinvoiceOutcome,
  ReinvoiceView,
} from "../interfaces/bid-reinvoice.js";
import { DrizzleAccountingDocumentReader } from "./accounting/drizzle-accounting-document.reader.js";
import { insertInvoiceRaisedEvent } from "./drizzle-bid-invoice.repository.js";
import { DrizzleUnappliedMoneyReader } from "./drizzle-unapplied-money.reader.js";
import { penceToDecimal } from "./lot-reoffer.mappers.js";

/**
 * The readers the re-invoice uses, as the database builds them. The composition root hands these
 * (or others) to the reader and the repository; neither makes a reader of its own.
 */
export const drizzleReinvoiceReaders: IReinvoiceReaders = {
  unapplied: (db) => new DrizzleUnappliedMoneyReader(db),
  documents: (db) => new DrizzleAccountingDocumentReader(db, { now: () => new Date() }),
};

/** An offer to the next bidder that is still being made or is open to answer. */
const OPEN_OFFER_STATUSES = ["awaiting_seller", "ready", "offered"] as const;

/**
 * What a fulfilment record holds before anything has happened for the buyer who takes the sale up
 * again: awaiting payment, with nothing left of the cancelled sale on it.
 */
const FRESH_FULFILMENT = {
  status: "awaiting_payment",
  releaseApprovedByUserId: null,
  releaseApprovedAt: null,
  fulfilmentMethod: null,
  shippingCarrier: null,
  trackingNumber: null,
  collectedBy: null,
  collectedByUserId: null,
  collectedAt: null,
  addressSnapshot: null,
  paymentClearedAt: null,
  notes: null,
} as const satisfies Partial<typeof lotFulfilment.$inferInsert>;

type Snapshot = {
  readonly view: ReinvoiceView;
  readonly invoice: typeof bidInvoice.$inferSelect;
  /** The payment the invoice was paid with: its latest, which a default cancels. */
  readonly paid: typeof payment.$inferSelect | null;
  readonly creditNoteReference: string | null;
};

/** Whether the invoice is the one the lot's latest buyer default cancelled. */
async function isLatestDefaultInvoice(db: Database, invoice: typeof bidInvoice.$inferSelect) {
  const [latest] = await db
    .select({ paymentId: buyerDefault.paymentId })
    .from(buyerDefault)
    .where(eq(buyerDefault.lotId, invoice.lotId))
    .orderBy(desc(buyerDefault.createdAt), desc(buyerDefault.id))
    .limit(1);
  if (!latest?.paymentId) return false;
  const [cancelled] = await db
    .select({ invoiceId: payment.invoiceId })
    .from(payment)
    .where(eq(payment.id, latest.paymentId));
  return cancelled?.invoiceId === invoice.id;
}

/**
 * What the credit notes Books issued for an invoice took off it, in the mode Bid is aimed at, with
 * the reference of the last one. The notes are read through the same reader the accounting queue
 * uses (the Bid legal entity's own, never another's), and only an issued note counts: one still
 * queued or parked has not credited the invoice yet.
 */
async function creditedBy(
  db: Database,
  readers: IReinvoiceReaders,
  invoiceId: string,
  mode: ReinvoiceBooksMode | null,
): Promise<{ pence: number; noteReference: string | null }> {
  const none = { pence: 0, noteReference: null };
  if (mode === null) return none;
  const reference = laxReference("bid", "invoice", invoiceId.toLowerCase());
  if (!reference.ok) return none;
  const target = { provider: "books", mode } as const;
  const documents = readers.documents(db);
  const notes = await documents.creditNotesFor("bid", reference.value, target);
  if (!notes.ok) return none;
  let pence = 0;
  let noteReference: string | null = null;
  for (const note of notes.value) {
    const stored = await documents.findByReference("bid", note.reference, target);
    if (!stored.ok || stored.value === null || stored.value.record.status !== "issued") continue;
    pence += stored.value.totals.grossPence;
    noteReference = note.reference;
  }
  return { pence, noteReference };
}

/**
 * The open tasks that hold money which reached the cancelled payment: the payment webhook checks
 * the amount before the status, so late money of the wrong amount is kept as `amount_mismatch`,
 * not `invoice_cancelled`, and must be read the same way. The domain's list is the one a capture
 * closes by, so money applied here always closes its task.
 */
const LATE_MONEY_REASONS = UNAPPLIED_MONEY_LATE_AFTER_CANCEL;

type LateMoneyRead = {
  readonly money: ReinvoiceLateMoney | null;
  readonly refusal: { code: ReinvoiceStoredRefusalCode; detail?: string } | null;
};

const NO_LATE_MONEY: LateMoneyRead = { money: null, refusal: null };

const lateMoneyRefusal = (code: ReinvoiceStoredRefusalCode, detail?: string): LateMoneyRead => ({
  money: null,
  refusal: detail === undefined ? { code } : { code, detail },
});

/** What a refund marker says of the money, as the code that refuses it. */
const REFUND_STANDING_CODE = {
  pending: "late_money_refund_pending",
  part: "late_money_part_refunded",
  whole: "late_money_refunded",
} as const satisfies Record<string, ReinvoiceStoredRefusalCode>;

/**
 * The money that reached the cancelled payment after the default, from the open unapplied-money
 * task the payment webhook opened for it (`invoice_cancelled`; a card, or a bank transfer taken on
 * the payment's checkout). `planReinvoiceAfterCreditNote` decides what rule 2 does with it: the
 * first payment raises the one new invoice and is applied to it. What the rule refuses (more than
 * the invoice, another payer) or leaves for a refund, and what it would apply in part (this
 * capture records only whole payments), is refused here in its own words, so the money is never
 * stranded behind a new invoice the buyer would be asked to pay again.
 */
async function lateMoneyOf(
  db: Database,
  readers: IReinvoiceReaders,
  credited: typeof bidInvoice.$inferSelect,
  paid: typeof payment.$inferSelect,
  credit: { pence: number; noteReference: string | null },
): Promise<LateMoneyRead> {
  const unapplied = readers.unapplied(db);
  const open = await unapplied.listOpen(
    { paymentId: paid.id, reasons: LATE_MONEY_REASONS, limit: 5 },
    db,
  );
  const [item] = open;
  if (!item) return NO_LATE_MONEY;
  if (open.length > 1) return lateMoneyRefusal("late_money_more_than_one");
  // A refund of this money (in part, pending, or in full) was reported under its key: the task
  // stays open with its full amount, but not all of it is there to apply. The latest report
  // counts, so a refund that failed since blocks nothing.
  const refunds = await unapplied.latestRefundSeen(item.dedupeKey, db);
  const standing = refunds ? unappliedRefundStanding(refunds, item.amountCents) : "none";
  if (standing !== "none") return lateMoneyRefusal(REFUND_STANDING_CODE[standing]);
  if (item.paymentGroupId) return lateMoneyRefusal("late_money_in_group");
  const amount = item.amountCents;
  if (
    !Number.isSafeInteger(amount) ||
    item.currency.toUpperCase() !== "GBP" ||
    (!item.stripePaymentIntentId && !item.stripeChargeId)
  ) {
    return lateMoneyRefusal("late_money_unreadable");
  }
  // Applying the money records its charge on the new payment. A charge id that is not recorded
  // would be looked up at Stripe, which is never done inside this locked transaction.
  if (!item.stripeChargeId) return lateMoneyRefusal("late_money_no_charge");
  if (paid.stripeChargeId !== null && paid.stripeChargeId === item.stripeChargeId) {
    return lateMoneyRefusal("late_money_already_recorded");
  }
  const reference = laxReference("bid", "payment", paid.id.toLowerCase());
  if (reference.ok) {
    const booked = await readers.documents(db).findByReference("bid", reference.value);
    if (booked.ok && booked.value !== null) return lateMoneyRefusal("late_money_booked");
  }
  const plan = planReinvoiceAfterCreditNote(
    {
      invoiceId: credited.id,
      lotId: credited.lotId,
      buyerLegalEntityId: credited.buyerLegalEntityId,
      totalPence: Number(credited.totalPence),
      creditNoteReference: credit.noteReference,
      creditedPence: credit.pence,
    },
    {
      paymentId: paid.id,
      // The money was taken on this buyer account's own payment, so it came from this account.
      payerLegalEntityId: paid.buyerLegalEntityId,
      amountPence: amount,
    },
    null,
  );
  if (!plan.ok) {
    return plan.refusal.code === "overpaid"
      ? lateMoneyRefusal("late_money_overpaid")
      : lateMoneyRefusal("late_money_unreadable", plan.refusal.message);
  }
  if (plan.value.kind !== "raise_new_invoice") {
    return lateMoneyRefusal("late_money_unreadable", "the money is already applied");
  }
  if (plan.value.allocation.amountPence !== plan.value.newInvoice.totalPence) {
    return lateMoneyRefusal("late_money_part_paid");
  }
  return {
    money: {
      payer: {
        buyerId: paid.buyerId,
        buyerLegalEntityId: paid.buyerLegalEntityId,
      },
      amountPence: amount,
      stripePaymentIntentId: item.stripePaymentIntentId,
      stripeChargeId: item.stripeChargeId,
    },
    refusal: null,
  };
}

/**
 * Whether finance's refund of the blocked capture still stands for the payment: its
 * `blocked_capture` rows (written in the same transaction that moved it cancelled -> refunded)
 * net of any `refund_reversal` rows (negative pence, written when Stripe reports the refund failed
 * or was reversed) leave money back with the buyer. A refund that was reversed returned nothing,
 * so the payment is not one that never held a sale's money.
 */
async function blockedCaptureRefunded(db: Database, paymentId: string): Promise<boolean> {
  const [row] = await db
    .select({ netPence: sql<string>`coalesce(sum(${paymentRefund.amountPence}), 0)` })
    .from(paymentRefund)
    .where(
      and(
        eq(paymentRefund.paymentId, paymentId),
        inArray(paymentRefund.source, ["blocked_capture", "refund_reversal"]),
      ),
    );
  return Number.parseInt(row?.netPence ?? "0", 10) > 0;
}

/**
 * Whether the payment the credited invoice was paid with is one a new invoice may follow: a
 * cancelled one, or one finance's refund of the blocked capture moved cancelled -> refunded (its
 * money is back with the buyer, so the new invoice is paid with nothing applied). Any other
 * refunded payment held a sale's money and is never followed. The one rule the card and the
 * action both read, so they cannot disagree.
 */
async function paymentRefusalOf(
  db: Database,
  paid: typeof payment.$inferSelect | null,
): Promise<"payment_record_missing" | "payment_not_cancelled" | null> {
  if (!paid) return "payment_record_missing";
  if (paid.status === "cancelled") return null;
  if (paid.status === "refunded" && (await blockedCaptureRefunded(db, paid.id))) return null;
  return "payment_not_cancelled";
}

/**
 * A refunded payment has no late money to apply, but money for it that is still open (a second
 * charge, or the refunded one before its refund is final or after it failed) is not the buyer's
 * to pay again: while any such task is open the re-invoice waits.
 */
async function openMoneyOnRefunded(
  db: Database,
  readers: IReinvoiceReaders,
  paymentId: string,
): Promise<LateMoneyRead> {
  const open = await readers
    .unapplied(db)
    .listOpen({ paymentId, reasons: LATE_MONEY_REASONS, limit: 1 }, db);
  return open.length > 0 ? lateMoneyRefusal("late_money_refund_open") : NO_LATE_MONEY;
}

async function lotStanding(
  db: Database,
  invoice: typeof bidInvoice.$inferSelect,
  row: { status: string; winnerId: string | null; deletedAt: Date | null },
): Promise<ReinvoiceLotStanding> {
  if (row.status !== "ended" || row.deletedAt !== null) return "returned_to_inventory";
  const [otherLive] = await db
    .select({ id: bidInvoice.id })
    .from(bidInvoice)
    .where(
      and(
        eq(bidInvoice.lotId, invoice.lotId),
        isNull(bidInvoice.voidedAt),
        ne(bidInvoice.id, invoice.id),
      ),
    )
    .limit(1);
  if (row.winnerId !== null || otherLive) return "sold_again";
  const [open] = await db
    .select({ id: lotReoffer.id })
    .from(lotReoffer)
    .where(
      and(
        eq(lotReoffer.lotId, invoice.lotId),
        inArray(lotReoffer.status, [...OPEN_OFFER_STATUSES]),
      ),
    )
    .limit(1);
  return open ? "offer_open" : "free";
}

async function snapshot(
  db: Database,
  readers: IReinvoiceReaders,
  invoiceId: string,
  mode: ReinvoiceBooksMode | null,
): Promise<Snapshot | null> {
  const [invoice] = await db.select().from(bidInvoice).where(eq(bidInvoice.id, invoiceId));
  if (!invoice) return null;
  const [lotRow] = await db
    .select({
      title: lot.title,
      status: lot.status,
      winnerId: lot.winnerId,
      deletedAt: lot.deletedAt,
    })
    .from(lot)
    .where(eq(lot.id, invoice.lotId));
  if (!lotRow) return null;
  const [follower] = await db
    .select({ id: bidInvoice.id, number: bidInvoice.number })
    .from(bidInvoice)
    .where(eq(bidInvoice.followsInvoiceId, invoice.id))
    .limit(1);
  const [buyer] = await db
    .select({ name: legalEntity.displayName })
    .from(legalEntity)
    .where(eq(legalEntity.id, invoice.buyerLegalEntityId));
  const credit = await creditedBy(db, readers, invoice.id, mode);
  const facts: ReinvoiceFacts = {
    invoice: {
      id: invoice.id,
      cancelled: invoice.voidedAt !== null,
      totalPence: Number(invoice.totalPence),
    },
    creditedPence: credit.pence,
    followedByInvoiceId: follower?.id ?? null,
    lot: await lotStanding(db, invoice, lotRow),
  };
  const [paid] = await db
    .select()
    .from(payment)
    .where(eq(payment.invoiceId, invoice.id))
    .orderBy(desc(payment.createdAt))
    .limit(1);
  // Money that arrived late only matters once the invoice is credited: on a cancelled payment it
  // is applied or refused, on a refunded one (the blocked capture's refund) it is waited for.
  let late = NO_LATE_MONEY;
  if (paid && credit.pence > 0) {
    if (paid.status === "cancelled") late = await lateMoneyOf(db, readers, invoice, paid, credit);
    else if (paid.status === "refunded") late = await openMoneyOnRefunded(db, readers, paid.id);
  }
  return {
    invoice,
    paid: paid ?? null,
    creditNoteReference: credit.noteReference,
    view: {
      facts,
      lotId: invoice.lotId,
      lotTitle: lotRow.title,
      buyerLegalEntityId: invoice.buyerLegalEntityId,
      buyerAccountName: buyer?.name ?? null,
      creditedInvoiceNumber: invoice.number,
      latestDefault: await isLatestDefaultInvoice(db, invoice),
      paymentRefusal: await paymentRefusalOf(db, paid ?? null),
      lateMoney: late.money,
      lateMoneyRefusal: late.refusal,
      followedBy: follower ? { invoiceId: follower.id, number: follower.number } : null,
    },
  };
}

/** Reads what the Re-invoice screen and the action decide on, with no lock. */
export class DrizzleBidReinvoiceReader implements IBidReinvoiceReader {
  constructor(
    private readonly db: Database,
    private readonly readers: IReinvoiceReaders = drizzleReinvoiceReaders,
  ) {}

  async read(
    creditedInvoiceId: string,
    booksMode: ReinvoiceBooksMode | null,
  ): Promise<ReinvoiceView | null> {
    return (await snapshot(this.db, this.readers, creditedInvoiceId, booksMode))?.view ?? null;
  }
}

/**
 * Raises the one invoice that follows a credited invoice. Lock order is the lot, then the credited
 * invoice (the order a buyer default and a re-award use), and everything is read again under those
 * locks, so a second request, a default or an offer that raced this one is seen. The unique index
 * on `follows_invoice_id` is the last guard: one credited invoice never has two follow-ups.
 */
export class DrizzleBidReinvoiceRepository implements IBidReinvoiceRepository {
  constructor(
    private readonly db: Database,
    /** Applies late money to the new invoice's payment; without it, late money is refused. */
    private readonly lateMoney: IReinvoiceLateMoneyCapture | null = null,
    private readonly readers: IReinvoiceReaders = drizzleReinvoiceReaders,
  ) {}

  async reinvoice(input: ReinvoiceInput): Promise<ReinvoiceOutcome> {
    return this.db.transaction(async (tx) => {
      const database = tx as unknown as Database;
      const refuse = (code: ReinvoiceRepositoryRefusalCode, detail?: string) =>
        (detail === undefined
          ? { kind: "refused", code }
          : { kind: "refused", code, detail }) as ReinvoiceOutcome;
      const [located] = await database
        .select({ lotId: bidInvoice.lotId })
        .from(bidInvoice)
        .where(eq(bidInvoice.id, input.creditedInvoiceId));
      if (!located) return { kind: "not_found" } as const;
      await database
        .select({ id: lot.id })
        .from(lot)
        .where(eq(lot.id, located.lotId))
        .for("update");
      await database
        .select({ id: bidInvoice.id })
        .from(bidInvoice)
        .where(eq(bidInvoice.id, input.creditedInvoiceId))
        .for("update");
      // Then the invoice's payment, the row the payment webhook and every refund lock, and the
      // key of each open unapplied-money task for it, so money that is being recorded, refunded
      // or closed at this moment is seen as it is once these are held.
      const lockedPayments = await database
        .select({ id: payment.id })
        .from(payment)
        .where(eq(payment.invoiceId, input.creditedInvoiceId))
        .orderBy(asc(payment.id))
        .for("update");
      const unapplied = this.readers.unapplied(database);
      // Sorted keys: the refund webhook takes the same payments, then keys, in the same order.
      const keys: string[] = [];
      for (const row of lockedPayments) {
        const open = await unapplied.listOpen(
          { paymentId: row.id, reasons: LATE_MONEY_REASONS, limit: 5 },
          database,
        );
        keys.push(...open.map((task) => task.dedupeKey));
      }
      for (const key of keys.sort()) await unapplied.lockKey(database, key);

      const read = await snapshot(database, this.readers, input.creditedInvoiceId, input.booksMode);
      if (!read) return { kind: "not_found" } as const;
      const decision = checkReinvoice(read.view.facts);
      if (!decision.ok) {
        return refuse(decision.refusal.code, decision.refusal.message);
      }
      if (!read.view.latestDefault) return refuse("not_latest_default");
      const credited = read.invoice;

      // The payment that was made for the credited invoice says who bought it and what the seller
      // was to be paid; the new invoice takes the same, unchanged.
      const paid = read.paid;
      // The same check the card reads (`view.paymentRefusal`): a cancelled payment, or one finance's
      // refund of the blocked capture moved cancelled -> refunded and that refund still stands.
      if (read.view.paymentRefusal) return refuse(read.view.paymentRefusal);
      if (!paid) return refuse("payment_record_missing");
      // Money that arrived late and cannot be applied to a new invoice stops the action: a new
      // invoice would ask the buyer to pay for the sale a second time. On a refunded payment,
      // money still open for it stops it too, until its refund has gone through.
      if (read.view.lateMoneyRefusal) {
        return refuse(read.view.lateMoneyRefusal.code, read.view.lateMoneyRefusal.detail);
      }
      const late = read.view.lateMoney;
      // The hold check every capture makes (AML hold, sanctions, a closed account), asked under
      // the locks: no way of capturing skips it, and a re-invoice that applies money is one.
      const block = late ? await input.lateMoneyBlock(late.payer) : null;
      if (block) return refuse(lateMoneyBlockCode(block));
      if (late && !this.lateMoney) return refuse("late_money_not_supported_here");
      // The entities on the payment, the invoice and the lot must be the same ones: a mismatch
      // is a stored record that disagrees with itself, never something to invoice from.
      const [lotOwner] = await database
        .select({ seller: lot.sellerLegalEntityId })
        .from(lot)
        .where(eq(lot.id, credited.lotId));
      if (
        paid.buyerLegalEntityId !== credited.buyerLegalEntityId ||
        paid.sellerLegalEntityId !== credited.sellerLegalEntityId ||
        paid.lotId !== credited.lotId ||
        lotOwner?.seller !== credited.sellerLegalEntityId
      ) {
        throw new Error(
          `Invoice ${credited.id} does not agree with its payment and lot, so it is not re-invoiced`,
        );
      }
      const lines = await database
        .select()
        .from(bidInvoiceLine)
        .where(eq(bidInvoiceLine.invoiceId, credited.id))
        .orderBy(asc(bidInvoiceLine.position));
      if (lines.length === 0) return refuse("lines_missing");
      const hammer = lines.find((line) => line.kind === "hammer");
      if (!hammer || hammer.amountPence <= 0) return refuse("hammer_missing");
      const [terms] = await database
        .select()
        .from(saleSellerTerms)
        .where(eq(saleSellerTerms.paymentId, paid.id));
      if (!terms) return refuse("terms_missing");

      const [created] = await database
        .insert(bidInvoice)
        .values({
          lotId: credited.lotId,
          buyerLegalEntityId: credited.buyerLegalEntityId,
          sellerLegalEntityId: credited.sellerLegalEntityId,
          totalPence: credited.totalPence,
          raisedAt: input.raisedAt,
          dueAt: input.dueAt,
          pricingPolicyId: credited.pricingPolicyId,
          source: "raised",
          followsInvoiceId: credited.id,
        })
        .returning();
      if (!created) throw new Error("The follow-up invoice was not stored");
      const lineRows = await database
        .insert(bidInvoiceLine)
        .values(
          lines.map((line) => ({
            invoiceId: created.id,
            position: line.position,
            kind: line.kind,
            label: line.label,
            ratePercent: line.ratePercent,
            amountPence: line.amountPence,
          })),
        )
        .returning();
      // Raised first, so the books hear of the invoice before any payment is made against it.
      await insertInvoiceRaisedEvent(database, created, lineRows);
      const [newPayment] = await database
        .insert(payment)
        .values({
          lotId: paid.lotId,
          buyerId: paid.buyerId,
          buyerLegalEntityId: paid.buyerLegalEntityId,
          sellerLegalEntityId: paid.sellerLegalEntityId,
          amount: sql<string>`${created.totalPence}::numeric / 100`,
          platformFee: paid.platformFee,
          status: "pending",
          invoiceId: created.id,
        })
        .returning();
      if (!newPayment) throw new Error("The follow-up payment was not stored");
      const { id: _id, paymentId: _paymentId, computedAt: _computedAt, ...kept } = terms;
      await database.insert(saleSellerTerms).values({ ...kept, paymentId: newPayment.id });

      // The sale is taken up again for the same buyer, at the price it was invoiced at: the lot
      // has its winner and price back (and the moment it was taken up as its end, as a re-award
      // sets it), the winning bid is theirs again, and the fulfilment record starts at "awaiting
      // payment".
      await database
        .update(lot)
        .set({
          winnerId: paid.buyerId,
          buyerLegalEntityId: paid.buyerLegalEntityId,
          currentPrice: penceToDecimal(hammer.amountPence),
          endTime: input.raisedAt,
          updatedAt: input.raisedAt,
        })
        .where(eq(lot.id, credited.lotId));
      const [winning] = await database
        .select({ id: bid.id })
        .from(bid)
        .where(
          and(
            eq(bid.lotId, credited.lotId),
            eq(bid.bidderId, paid.buyerId),
            eq(bid.buyerLegalEntityId, paid.buyerLegalEntityId),
          ),
        )
        .orderBy(desc(bid.amount), desc(bid.createdAt))
        .limit(1);
      await database.update(bid).set({ isWinning: false }).where(eq(bid.lotId, credited.lotId));
      if (winning) {
        await database.update(bid).set({ isWinning: true }).where(eq(bid.id, winning.id));
      }
      await database
        .insert(lotFulfilment)
        .values({ lotId: credited.lotId, paymentId: newPayment.id, ...FRESH_FULFILMENT })
        .onConflictDoUpdate({
          target: lotFulfilment.lotId,
          set: { ...FRESH_FULFILMENT, paymentId: newPayment.id, updatedAt: input.raisedAt },
        });

      // The audit trail names who raised it. Like the other staff actions on a sale, it is
      // recorded for the seller's legal entity.
      await database.insert(domainEvent).values({
        aggregateType: "bid_invoice",
        aggregateId: created.id,
        eventType: "invoice.reinvoiced",
        producer: "packages/db",
        actorUserId: input.actorUserId,
        actingLegalEntityId: created.sellerLegalEntityId,
        payload: {
          creditedInvoiceId: credited.id,
          newInvoiceId: created.id,
          lotId: created.lotId,
          buyerLegalEntityId: created.buyerLegalEntityId,
          totalPence: Number(created.totalPence),
          key: reinvoiceKey(credited.id),
          reason: input.reason,
        },
        schemaVersion: 1,
      });

      // Money that already arrived is applied to the new invoice's payment: captured from that
      // intent and charge through the capture every payment takes (`payment.captured`, the
      // receipt, fulfilment), which also closes the unapplied-money task. Payouts and the books
      // follow from that event, once, for this payment alone: the cancelled one never captured.
      let afterCommit: (() => Promise<void>) | undefined;
      if (late && this.lateMoney) {
        const captured = await this.lateMoney.captureInTransaction({
          tx: database,
          paymentId: newPayment.id,
          stripePaymentIntentId: late.stripePaymentIntentId,
          stripeChargeId: late.stripeChargeId,
          actorUserId: input.actorUserId,
        });
        if (!captured.captured) {
          throw new Error(`The late payment was not applied to the new invoice ${created.id}`);
        }
        afterCommit = captured.afterCommit;
      }

      return {
        kind: "raised",
        newInvoiceId: created.id,
        paymentId: newPayment.id,
        lotId: created.lotId,
        totalPence: Number(created.totalPence),
        ...(afterCommit ? { afterCommit } : {}),
      } as const;
    });
  }
}
