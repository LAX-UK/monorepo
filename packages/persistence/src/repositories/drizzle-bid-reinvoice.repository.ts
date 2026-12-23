import {
  type ReinvoiceFacts,
  type ReinvoiceLotStanding,
  checkReinvoice,
  laxReference,
  reinvoiceKey,
} from "@auction/accounting-domain";
import type { Database } from "@auction/db";
import {
  bid,
  bidInvoice,
  bidInvoiceLine,
  domainEvent,
  legalEntity,
  lot,
  lotFulfilment,
  lotReoffer,
  payment,
  saleSellerTerms,
} from "@auction/db/schema";
import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type {
  IBidReinvoiceReader,
  IBidReinvoiceRepository,
  ReinvoiceBooksMode,
  ReinvoiceInput,
  ReinvoiceOutcome,
  ReinvoiceView,
} from "../interfaces/bid-reinvoice.js";
import { insertInvoiceRaisedEvent } from "./drizzle-bid-invoice.repository.js";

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
};

/** The gross of the credit notes Books issued for an invoice, in the mode Bid is aimed at. */
async function creditedPence(
  db: Database,
  invoiceId: string,
  mode: ReinvoiceBooksMode | null,
): Promise<number> {
  if (mode === null) return 0;
  const reference = laxReference("bid", "invoice", invoiceId.toLowerCase());
  if (!reference.ok) return 0;
  const rows = await db.execute<{ gross: string | null }>(sql`
    select coalesce(sum(gross_pence), 0)::text as gross
      from accounting_document
     where product = 'bid'
       and target_provider = 'books'
       and target_mode = ${mode}
       and kind = 'credit_note'
       and state = 'issued'
       and payload ->> 'invoiceReference' = ${reference.value}`);
  return Number(rows.rows[0]?.gross ?? 0);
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
  const facts: ReinvoiceFacts = {
    invoice: {
      id: invoice.id,
      cancelled: invoice.voidedAt !== null,
      totalPence: Number(invoice.totalPence),
    },
    creditedPence: await creditedPence(db, invoice.id, mode),
    followedByInvoiceId: follower?.id ?? null,
    lot: await lotStanding(db, invoice, lotRow),
  };
  return {
    invoice,
    view: {
      facts,
      lotId: invoice.lotId,
      lotTitle: lotRow.title,
      buyerLegalEntityId: invoice.buyerLegalEntityId,
      buyerAccountName: buyer?.name ?? null,
      creditedInvoiceNumber: invoice.number,
      followedBy: follower ? { invoiceId: follower.id, number: follower.number } : null,
    },
  };
}

/** Reads what the Re-invoice screen and the action decide on, with no lock. */
export class DrizzleBidReinvoiceReader implements IBidReinvoiceReader {
  constructor(private readonly db: Database) {}

  async read(
    creditedInvoiceId: string,
    booksMode: ReinvoiceBooksMode | null,
  ): Promise<ReinvoiceView | null> {
    return (await snapshot(this.db, creditedInvoiceId, booksMode))?.view ?? null;
  }
}

/**
 * Raises the one invoice that follows a credited invoice. Lock order is the lot, then the credited
 * invoice (the order a buyer default and a re-award use), and everything is read again under those
 * locks, so a second request, a default or an offer that raced this one is seen. The unique index
 * on `follows_invoice_id` is the last guard: one credited invoice never has two follow-ups.
 */
export class DrizzleBidReinvoiceRepository implements IBidReinvoiceRepository {
  constructor(private readonly db: Database) {}

  async reinvoice(input: ReinvoiceInput): Promise<ReinvoiceOutcome> {
    return this.db.transaction(async (tx) => {
      const database = tx as unknown as Database;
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

      const read = await snapshot(database, input.creditedInvoiceId, input.booksMode);
      if (!read) return { kind: "not_found" } as const;
      const decision = checkReinvoice(read.view.facts);
      if (!decision.ok) {
        return {
          kind: "refused",
          code: decision.refusal.code,
          message: decision.refusal.message,
        } as const;
      }
      const credited = read.invoice;

      // The payment that was made for the credited invoice says who bought it and what the seller
      // was to be paid; the new invoice takes the same, unchanged.
      const [paid] = await database
        .select()
        .from(payment)
        .where(eq(payment.invoiceId, credited.id))
        .orderBy(desc(payment.createdAt))
        .limit(1);
      if (!paid) {
        return {
          kind: "refused",
          code: "not_credited",
          message: "This invoice has no payment record to follow.",
        } as const;
      }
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
      if (lines.length === 0) {
        return {
          kind: "refused",
          code: "not_credited",
          message: "This invoice has no lines to copy.",
        } as const;
      }
      const [terms] = await database
        .select()
        .from(saleSellerTerms)
        .where(eq(saleSellerTerms.paymentId, paid.id));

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
      if (terms) {
        const { id: _id, paymentId: _paymentId, computedAt: _computedAt, ...kept } = terms;
        await database.insert(saleSellerTerms).values({ ...kept, paymentId: newPayment.id });
      }

      // The sale is taken up again for the same buyer: the lot has its winner back, the winning
      // bid is theirs again, and the fulfilment record starts at "awaiting payment".
      const now = new Date();
      await database
        .update(lot)
        .set({
          winnerId: paid.buyerId,
          buyerLegalEntityId: paid.buyerLegalEntityId,
          updatedAt: now,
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
          set: { ...FRESH_FULFILMENT, paymentId: newPayment.id, updatedAt: now },
        });

      // The books hear of the new invoice like any other, and the audit trail names who raised it.
      await insertInvoiceRaisedEvent(database, created, lineRows);
      await database.insert(domainEvent).values({
        aggregateType: "bid_invoice",
        aggregateId: created.id,
        eventType: "invoice.reinvoiced",
        producer: "packages/db",
        actorUserId: input.actorUserId,
        actingLegalEntityId: created.buyerLegalEntityId,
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

      return {
        kind: "raised",
        newInvoiceId: created.id,
        paymentId: newPayment.id,
        lotId: created.lotId,
        totalPence: Number(created.totalPence),
      } as const;
    });
  }
}
