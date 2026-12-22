import type { Database } from "@auction/db";
import {
  bid,
  bidInvoice,
  buyerDefault,
  lot,
  lotFulfilment,
  payment,
  sourceOfFunds,
} from "@auction/db/schema";
import { invoiceHoldsMoney } from "@auction/domain";
import type { PaymentStatus } from "@auction/types";
import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import {
  BuyerDefaultConflictError,
  type BuyerDefaultLotFacts,
  type IBuyerDefaultReader,
  type IBuyerDefaultRepository,
  type RecordBuyerDefaultInput,
} from "../interfaces/buyer-default.js";
import { DrizzleLotTransitionGuardReader } from "./drizzle-lot-transition-guard.reader.js";

/** Payments that can still be voided: nothing has been paid or is being paid. */
const VOIDABLE = ["pending", "cancelled"] as const;
/** A payment held for checks is voidable only while no money has been received on it. */
const HELD = "requires_manual_review";
const OPEN_FIRST = ["pending", "authorized", "captured", "requires_manual_review", "refunded"];

/**
 * Whether another invoice of the same "Pay several" payment is paid. The group's money arrived as
 * one payment, so a held member of it is not known to be unpaid.
 */
async function groupHasPaidMember(
  db: Database,
  paymentId: string,
  paymentGroupId: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: payment.id })
    .from(payment)
    .where(
      and(
        eq(payment.paymentGroupId, paymentGroupId),
        ne(payment.id, paymentId),
        inArray(payment.status, ["authorized", "captured", "refunded"]),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export class DrizzleBuyerDefaultReader implements IBuyerDefaultReader {
  private readonly guards: DrizzleLotTransitionGuardReader;

  constructor(private readonly db: Database) {
    this.guards = new DrizzleLotTransitionGuardReader(db);
  }

  async readFacts(lotId: string): Promise<BuyerDefaultLotFacts | null> {
    const [row] = await this.db
      .select({
        id: lot.id,
        title: lot.title,
        lotNumber: lot.lotNumber,
        status: lot.status,
        saleId: lot.saleId,
        winnerId: lot.winnerId,
        buyerLegalEntityId: lot.buyerLegalEntityId,
        sellerLegalEntityId: lot.sellerLegalEntityId,
        hammerPrice: lot.currentPrice,
        wonAt: lot.endTime,
        deletedAt: lot.deletedAt,
      })
      .from(lot)
      .where(eq(lot.id, lotId))
      .limit(1);
    if (!row || row.deletedAt) return null;

    const [payments, fulfilment, bids, counts] = await Promise.all([
      row.buyerLegalEntityId
        ? this.db
            .select({
              id: payment.id,
              status: payment.status,
              stripePaymentIntentId: payment.stripePaymentIntentId,
              stripeChargeId: payment.stripeChargeId,
              transferReceivedPence: payment.transferReceivedPence,
              heldMoneyReceivedAt: payment.heldMoneyReceivedAt,
              paymentGroupId: payment.paymentGroupId,
              amount: payment.amount,
              raisedAt: payment.createdAt,
              dueAt: bidInvoice.dueAt,
            })
            .from(payment)
            .leftJoin(bidInvoice, eq(bidInvoice.id, payment.invoiceId))
            .where(
              and(eq(payment.lotId, lotId), eq(payment.buyerLegalEntityId, row.buyerLegalEntityId)),
            )
            .orderBy(
              sql`CASE WHEN ${payment.status} IN (${sql.join(
                OPEN_FIRST.map((s) => sql`${s}`),
                sql`, `,
              )}) THEN 0 ELSE 1 END`,
              desc(payment.createdAt),
            )
            .limit(1)
        : Promise.resolve([]),
      this.db
        .select({ status: lotFulfilment.status })
        .from(lotFulfilment)
        .where(eq(lotFulfilment.lotId, lotId))
        .limit(1),
      this.db
        .select({
          userId: bid.bidderId,
          legalEntityId: bid.buyerLegalEntityId,
          amount: bid.amount,
        })
        .from(bid)
        .where(eq(bid.lotId, lotId)),
      this.guards.countForLot(lotId),
    ]);

    const p = payments[0];
    return {
      lot: {
        id: row.id,
        title: row.title,
        lotNumber: row.lotNumber,
        status: row.status,
        saleId: row.saleId,
        winnerId: row.winnerId,
        buyerLegalEntityId: row.buyerLegalEntityId,
        sellerLegalEntityId: row.sellerLegalEntityId,
        hammerPrice: String(row.hammerPrice),
        wonAt: row.wonAt,
      },
      payment: p
        ? {
            id: p.id,
            status: p.status,
            stripePaymentIntentId: p.stripePaymentIntentId,
            moneyReceived:
              invoiceHoldsMoney(p) ||
              (p.paymentGroupId !== null &&
                (await groupHasPaidMember(this.db, p.id, p.paymentGroupId))),
            amount: String(p.amount),
            raisedAt: p.raisedAt,
            dueAt: p.dueAt,
          }
        : null,
      fulfilmentStatus: fulfilment[0]?.status ?? null,
      hasOpenDispute: counts.openDisputeCount > 0,
      bids: bids.map((b) => ({ ...b, amount: String(b.amount) })),
    };
  }
}

export class DrizzleBuyerDefaultRepository implements IBuyerDefaultRepository {
  constructor(private readonly db: Database) {}

  /**
   * Lock order: the lot row, then the payment row. The succeeded-intent webhook, the late-capture
   * gate and the capture service lock only the payment row inside their transactions (their lot
   * and fulfilment work runs after commit), so no path takes the payment row and then the lot row.
   */
  async record(
    tx: Database,
    input: RecordBuyerDefaultInput,
  ): Promise<{ id: string; paymentStatusBefore: PaymentStatus | null }> {
    const [locked] = await tx
      .select({ status: lot.status, winnerId: lot.winnerId, entityId: lot.buyerLegalEntityId })
      .from(lot)
      .where(eq(lot.id, input.lotId))
      .for("update")
      .limit(1);
    if (
      !locked ||
      locked.status !== "ended" ||
      locked.winnerId !== input.buyerId ||
      locked.entityId !== input.buyerLegalEntityId
    ) {
      throw new BuyerDefaultConflictError();
    }

    let paymentStatusBefore: PaymentStatus | null = null;
    if (input.paymentId) {
      // The payment row is locked and read again here: the earlier read may be stale, and a
      // charge or a bank transfer can land at any moment before this lock is taken.
      const [row] = await tx
        .select({
          status: payment.status,
          stripeChargeId: payment.stripeChargeId,
          transferReceivedPence: payment.transferReceivedPence,
          heldMoneyReceivedAt: payment.heldMoneyReceivedAt,
          paymentGroupId: payment.paymentGroupId,
        })
        .from(payment)
        .where(eq(payment.id, input.paymentId))
        .for("update")
        .limit(1);
      const voidable =
        row !== undefined &&
        ((VOIDABLE as readonly string[]).includes(row.status) ||
          (row.status === HELD &&
            !invoiceHoldsMoney(row) &&
            !(
              row.paymentGroupId !== null &&
              (await groupHasPaidMember(tx, input.paymentId, row.paymentGroupId))
            )));
      if (!voidable) throw new BuyerDefaultConflictError();
      const voided = await tx
        .update(payment)
        .set({ status: "cancelled" })
        .where(and(eq(payment.id, input.paymentId), eq(payment.status, row.status)))
        .returning({ id: payment.id });
      if (voided.length === 0) throw new BuyerDefaultConflictError();
      paymentStatusBefore = row.status;
      if (row.status === HELD) await this.noteHeldPaymentCancelled(tx, input);
    }

    // The invoice is voided with its payment, so the lot can be invoiced afresh if it is won again.
    await tx
      .update(bidInvoice)
      .set({ voidedAt: new Date() })
      .where(
        and(
          eq(bidInvoice.lotId, input.lotId),
          eq(bidInvoice.buyerLegalEntityId, input.buyerLegalEntityId),
          isNull(bidInvoice.voidedAt),
        ),
      );

    // The sale is cancelled: the buyer's purchase reads it as cancelled, never as owed.
    await tx
      .insert(lotFulfilment)
      .values({ lotId: input.lotId, paymentId: input.paymentId, status: "cancelled" })
      .onConflictDoUpdate({
        target: lotFulfilment.lotId,
        set: { status: "cancelled", updatedAt: new Date() },
      });

    // The lot has no buyer any more; the winning bid stays in its history, marked not winning.
    await tx
      .update(lot)
      .set({ winnerId: null, buyerLegalEntityId: null, updatedAt: new Date() })
      .where(eq(lot.id, input.lotId));
    await tx.update(bid).set({ isWinning: false }).where(eq(bid.lotId, input.lotId));

    const [row] = await tx
      .insert(buyerDefault)
      .values({
        lotId: input.lotId,
        paymentId: input.paymentId,
        buyerId: input.buyerId,
        buyerLegalEntityId: input.buyerLegalEntityId,
        sellerLegalEntityId: input.sellerLegalEntityId,
        hammerPrice: input.hammerPrice,
        wonAt: input.wonAt,
        reason: input.reason,
        outcome: input.outcome,
        buyerRestricted: input.buyerRestricted,
        actorUserId: input.actorUserId,
      })
      .returning({ id: buyerDefault.id });
    if (!row) throw new BuyerDefaultConflictError();
    return { id: row.id, paymentStatusBefore };
  }

  /**
   * A held payment was cancelled: the buyer's open source-of-funds case, which may be what held it,
   * gets a note so compliance can close it on purpose. The case stays pending; nothing is approved.
   */
  private async noteHeldPaymentCancelled(
    tx: Database,
    input: RecordBuyerDefaultInput,
  ): Promise<void> {
    const note = `Held payment ${input.paymentId} for lot ${input.lotId} was cancelled by a buyer default (no money had been received). This case is still pending: close it deliberately.`;
    await tx
      .update(sourceOfFunds)
      .set({
        triageNotes: sql`CASE WHEN ${sourceOfFunds.triageNotes} IS NULL OR ${sourceOfFunds.triageNotes} = '' THEN ${note} ELSE ${sourceOfFunds.triageNotes} || E'\n' || ${note} END`,
        updatedAt: new Date(),
      })
      .where(and(eq(sourceOfFunds.userId, input.buyerId), eq(sourceOfFunds.status, "pending")));
  }

  async isVoided(paymentId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: buyerDefault.id })
      .from(buyerDefault)
      .where(eq(buyerDefault.paymentId, paymentId))
      .limit(1);
    return row !== undefined;
  }
}
