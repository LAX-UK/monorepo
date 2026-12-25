import type { Database } from "@auction/db";
import {
  bid,
  bidInvoice,
  buyerDefault,
  legalEntityMember,
  lot,
  lotFulfilment,
  payment,
  paymentGroup,
  sourceOfFunds,
} from "@auction/db/schema";
import { invoiceHoldsMoney } from "@auction/domain";
import type { PaymentStatus } from "@auction/types";
import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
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
 * Whether the "Pay several" payment an invoice belongs to has been let go (cancelled). Only then is
 * the invoice no longer part of a payment that may hold money: while the group is open, processing
 * or paid, its money arrived (or may arrive) as one payment, so no member of it is known to be
 * unpaid. A group that cannot be read counts as not cancelled (fail closed).
 */
async function groupIsCancelled(db: Database, paymentGroupId: string): Promise<boolean> {
  const [row] = await db
    .select({ status: paymentGroup.status })
    .from(paymentGroup)
    .where(eq(paymentGroup.id, paymentGroupId))
    .limit(1);
  return row?.status === "cancelled";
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
              (p.paymentGroupId !== null && !(await groupIsCancelled(this.db, p.paymentGroupId))),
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
      // A "Pay several" invoice is settled through its group, so the group row is locked before
      // the payment row, the same order settlement takes. Only a cancelled group lets one of its
      // invoices be cancelled on its own; a group that is open, processing or paid, or cannot be
      // read, refuses (fail closed).
      const [grouped] = await tx
        .select({ paymentGroupId: payment.paymentGroupId })
        .from(payment)
        .where(eq(payment.id, input.paymentId))
        .limit(1);
      if (!grouped) throw new BuyerDefaultConflictError();
      if (grouped.paymentGroupId !== null) {
        const [group] = await tx
          .select({ status: paymentGroup.status })
          .from(paymentGroup)
          .where(eq(paymentGroup.id, grouped.paymentGroupId))
          .for("update")
          .limit(1);
        if (group?.status !== "cancelled") throw new BuyerDefaultConflictError();
      }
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
        // Joined (or moved to) another group since the group was locked: not the one checked.
        row.paymentGroupId === grouped.paymentGroupId &&
        ((VOIDABLE as readonly string[]).includes(row.status) ||
          (row.status === HELD && !invoiceHoldsMoney(row)));
      if (!voidable) throw new BuyerDefaultConflictError();
      const voided = await tx
        .update(payment)
        .set({ status: "cancelled" })
        .where(and(eq(payment.id, input.paymentId), eq(payment.status, row.status)))
        .returning({ id: payment.id });
      if (voided.length === 0) throw new BuyerDefaultConflictError();
      paymentStatusBefore = row.status;
      if (row.status === HELD) await this.noteHeldPaymentCancelled(tx, input, input.paymentId);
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
   * A held payment was cancelled: the open source-of-funds cases of the buyer (the winner, the
   * payer and the account's members), which may be what held it, get a note so compliance can
   * close them on purpose. The cases stay pending; nothing is approved.
   */
  private async noteHeldPaymentCancelled(
    tx: Database,
    input: RecordBuyerDefaultInput,
    paymentId: string,
  ): Promise<void> {
    const note = `Held payment ${paymentId} for lot ${input.lotId} was cancelled by a buyer default (no money had been received). This case is still pending: close it deliberately.`;
    await tx
      .update(sourceOfFunds)
      .set({
        triageNotes: sql`CASE WHEN ${sourceOfFunds.triageNotes} IS NULL OR ${sourceOfFunds.triageNotes} = '' THEN ${note} ELSE ${sourceOfFunds.triageNotes} || E'\n' || ${note} END`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(sourceOfFunds.status, "pending"),
          or(
            // The winner, the user who paid the invoice, or anyone of the account billed.
            eq(sourceOfFunds.userId, input.buyerId),
            inArray(
              sourceOfFunds.userId,
              tx.select({ id: payment.buyerId }).from(payment).where(eq(payment.id, paymentId)),
            ),
            inArray(
              sourceOfFunds.userId,
              tx
                .select({ id: legalEntityMember.userId })
                .from(legalEntityMember)
                .where(eq(legalEntityMember.legalEntityId, input.buyerLegalEntityId)),
            ),
          ),
        ),
      );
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
