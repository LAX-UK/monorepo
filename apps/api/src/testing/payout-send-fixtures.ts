import { randomUUID } from "node:crypto";
import type { Database } from "@auction/db";
import {
  legalEntity,
  lot,
  payment,
  payout,
  payoutDisbursement,
  payoutLine,
  stripeRefundWatch,
} from "@auction/db/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import Stripe from "stripe";

/** One transfer as the fake Stripe holds it. */
export type FakeTransfer = {
  id: string;
  transfer_group: string;
  destination: string;
  amount: number;
  currency: string;
  source_transaction?: string;
  metadata: Record<string, string>;
  amount_reversed: number;
};

/** What the fake Stripe does with a create request. */
export type CreateBehaviour =
  | "ok"
  | "refuse"
  | "lose_response"
  | "drop_request"
  | "balance_short"
  /** Another request under the same key is still running. */
  | "in_use";

/**
 * An in-memory Stripe: it lists transfers by group, makes a transfer once per idempotency key,
 * knows each charge's amount and refunds, and can misbehave per request. It never leaves the
 * process.
 */
export class FakeStripe {
  /** Transfer IDs are unique across the table, so each fake Stripe names its own. */
  private readonly idPrefix = `tr_fake_${randomUUID().slice(0, 8)}`;
  readonly transfers: FakeTransfer[] = [];
  readonly creates: Array<{ key: string; params: Record<string, unknown> }> = [];
  private readonly byKey = new Map<string, FakeTransfer>();
  readonly charges = new Map<string, { amount: number; refunded: number }>();
  /** Decides what happens to the create request for these params; defaults to ok. */
  behave: (params: { amount: number; metadata: Record<string, string> }) => CreateBehaviour = () =>
    "ok";
  /** A slow Stripe, so a second caller has time to reach a lock. */
  delayMs = 0;
  /** While set, a create request is held in flight: Stripe has not made the transfer yet. */
  gate: Promise<void> | null = null;
  /** While set, a charge lookup is held: the send is still planning, nothing is written yet. */
  planGate: Promise<void> | null = null;

  readonly client = {
    charges: {
      retrieve: async (id: string) => {
        if (this.planGate) await this.planGate;
        const charge = this.charges.get(id);
        if (!charge) {
          throw new Stripe.errors.StripeInvalidRequestError({
            type: "invalid_request_error",
            message: "No such charge",
          } as never);
        }
        return {
          id,
          currency: "gbp",
          amount: charge.amount,
          amount_refunded: charge.refunded,
        };
      },
    },
    transfers: {
      list: async (params: { transfer_group?: string }) => ({
        data: this.transfers.filter((t) => t.transfer_group === params.transfer_group),
        has_more: false,
      }),
      create: async (
        params: Omit<FakeTransfer, "id" | "amount_reversed"> & { source_transaction?: string },
        options: { idempotencyKey: string },
      ) => {
        if (this.delayMs) await new Promise((resolve) => setTimeout(resolve, this.delayMs));
        if (this.gate) await this.gate;
        this.creates.push({ key: options.idempotencyKey, params });
        const seen = this.byKey.get(options.idempotencyKey);
        if (seen) return seen;
        const behaviour = this.behave(params);
        if (behaviour === "drop_request") {
          throw new Stripe.errors.StripeConnectionError({
            type: "api_error",
            message: "socket hang up",
          } as never);
        }
        if (behaviour === "refuse") {
          throw new Stripe.errors.StripeInvalidRequestError({
            type: "invalid_request_error",
            message:
              "Transfers using this transaction as a source must not exceed the source amount",
          } as never);
        }
        if (behaviour === "in_use") {
          throw new Stripe.errors.StripeInvalidRequestError({
            type: "invalid_request_error",
            code: "idempotency_key_in_use",
            statusCode: 400,
            message: "There is currently another in-progress request using this Idempotency Key",
          } as never);
        }
        if (behaviour === "balance_short") {
          throw new Stripe.errors.StripeInvalidRequestError({
            type: "invalid_request_error",
            code: "balance_insufficient",
            message: "Insufficient funds in Stripe account",
          } as never);
        }
        const transfer: FakeTransfer = {
          ...params,
          id: `${this.idPrefix}_${this.transfers.length + 1}`,
          amount_reversed: 0,
        };
        this.transfers.push(transfer);
        this.byKey.set(options.idempotencyKey, transfer);
        if (behaviour === "lose_response") {
          // Stripe made the transfer, and the answer never arrived.
          throw new Stripe.errors.StripeConnectionError({
            type: "api_error",
            message: "socket hang up",
          } as never);
        }
        return transfer;
      },
    },
  };
}

const SALE_GROSS_POUNDS = 100;
const SALE_FEE_POUNDS = 5;

export type SeededSale = { paymentId: string; lineId: string; chargeId: string };

export type SeededPayout = {
  payoutId: string;
  sellerId: string;
  sales: SeededSale[];
};

/** Rows made by a test, removed in the order the foreign keys need. */
export class PayoutSendFixtures {
  private readonly payoutIds: string[] = [];
  private readonly sellerIds: string[] = [];
  private readonly buyerIds: string[] = [];
  private readonly lotIds: string[] = [];
  private readonly chargeIds: string[] = [];

  constructor(
    readonly db: Database,
    readonly userId: string,
    readonly run: string,
    /** A second person, who approves what the first asks for. */
    readonly approverId: string = userId,
  ) {}

  /**
   * A scheduled payout of one seller with `count` sales, each of £100.00 with £5.00 kept by LAX, so
   * each is paid £95.00.
   */
  async payoutWithSales(count = 1): Promise<SeededPayout> {
    const { db } = this;
    const sellerId = randomUUID();
    const buyerId = randomUUID();
    await db.insert(legalEntity).values(
      [sellerId, buyerId].map((id, i) => ({
        id,
        displayName: `Send ${this.run} ${i}`,
        kind: "individual" as const,
        subkind: "private_collector" as const,
        createdByUserId: this.userId,
        status: "approved" as const,
      })),
    );
    this.sellerIds.push(sellerId);
    this.buyerIds.push(buyerId);
    const now = new Date();
    const gross = count * SALE_GROSS_POUNDS;
    const fee = count * SALE_FEE_POUNDS;
    const [created] = await db
      .insert(payout)
      .values({
        legalEntityId: sellerId,
        periodStart: new Date(0),
        periodEnd: now,
        grossAmount: gross.toFixed(2),
        platformFee: fee.toFixed(2),
        stripeFee: "0.00",
        netAmount: (gross - fee).toFixed(2),
        currency: "GBP",
        status: "scheduled",
      })
      .returning({ id: payout.id });
    const payoutId = created?.id as string;
    this.payoutIds.push(payoutId);
    const sales: SeededSale[] = [];
    for (let i = 0; i < count; i += 1) {
      const lotId = randomUUID();
      await db.insert(lot).values({
        id: lotId,
        title: `Send ${this.run} ${i}`,
        images: [],
        auctionType: "english",
        startingPrice: "10.00",
        currentPrice: "100.00",
        minBidIncrement: "10.00",
        startTime: new Date(now.getTime() - 3 * 86_400_000),
        endTime: new Date(now.getTime() - 86_400_000),
        status: "ended",
        sellerLegalEntityId: sellerId,
        winnerId: this.userId,
        buyerLegalEntityId: buyerId,
      });
      this.lotIds.push(lotId);
      const chargeId = `ch_${this.run}_${payoutId.slice(0, 6)}_${i}`;
      this.chargeIds.push(chargeId);
      const [paid] = await db
        .insert(payment)
        .values({
          lotId,
          buyerId: this.userId,
          buyerLegalEntityId: buyerId,
          sellerLegalEntityId: sellerId,
          amount: SALE_GROSS_POUNDS.toFixed(2),
          platformFee: SALE_FEE_POUNDS.toFixed(2),
          status: "captured",
          stripeChargeId: chargeId,
        })
        .returning({ id: payment.id });
      const [line] = await db
        .insert(payoutLine)
        .values({
          payoutId,
          paymentId: paid?.id as string,
          amount: SALE_GROSS_POUNDS.toFixed(2),
          kind: "sale",
        })
        .returning({ id: payoutLine.id });
      sales.push({
        paymentId: paid?.id as string,
        lineId: line?.id as string,
        chargeId,
      });
    }
    return { payoutId, sellerId, sales };
  }

  /**
   * An extra payment to the seller that a second person approved: a positive adjustment line, with
   * the payout's figures worked again from its lines (the sales' hammer, the fee on them, the extra).
   */
  async addApprovedAdjustment(seeded: SeededPayout, pounds: number): Promise<string> {
    const { db } = this;
    const [line] = await db
      .insert(payoutLine)
      .values({
        payoutId: seeded.payoutId,
        paymentId: null,
        amount: pounds.toFixed(2),
        kind: "adjustment",
        createdByUserId: this.userId,
        note: "Extra payment",
      })
      .returning({ id: payoutLine.id });
    const gross = seeded.sales.length * SALE_GROSS_POUNDS + pounds;
    const fee = seeded.sales.length * SALE_FEE_POUNDS;
    await db
      .update(payout)
      .set({
        grossAmount: gross.toFixed(2),
        platformFee: fee.toFixed(2),
        netAmount: (gross - fee).toFixed(2),
      })
      .where(eq(payout.id, seeded.payoutId));
    const lineId = line?.id as string;
    await db.execute(sql`
      INSERT INTO payout_approval (payout_id, kind, line_id, requested_by_user_id, approved_by_user_id,
                                   approved_at, approved_on)
      VALUES (${seeded.payoutId}::uuid, 'adjustment', ${lineId}::uuid, ${this.userId},
              ${this.approverId}, now(), current_date)`);
    return lineId;
  }

  /** A buyer refund Stripe has not finished, so the payment's sale cannot be paid yet. */
  async openRefundOn(sale: SeededSale): Promise<void> {
    await this.db.insert(stripeRefundWatch).values({
      stripeRefundId: `re_${randomUUID()}`,
      stripeChargeId: sale.chargeId,
      status: "pending",
      amountPence: 1000,
      paymentId: sale.paymentId,
    });
  }

  /**
   * Leaves nothing for a later test's sweep to pick up: every payout made here that is still being
   * sent is closed as failed, and every transfer nobody answered is refused.
   */
  async quiet(): Promise<void> {
    if (this.payoutIds.length === 0) return;
    await this.db
      .update(payoutDisbursement)
      .set({ status: "failed" })
      .where(
        and(
          inArray(payoutDisbursement.payoutId, this.payoutIds),
          inArray(payoutDisbursement.status, ["pending", "outcome_unknown"]),
        ),
      );
    await this.db
      .update(payout)
      .set({ status: "failed" })
      .where(and(inArray(payout.id, this.payoutIds), eq(payout.status, "sending")));
  }

  /**
   * The sweep and the reconcile look at every payout in the database. Before a test of them, closes
   * any payout a failed or interrupted run left being sent, so the test sees only its own.
   */
  async closeStrays(): Promise<void> {
    await this.db
      .update(payoutDisbursement)
      .set({ status: "failed" })
      .where(inArray(payoutDisbursement.status, ["pending", "outcome_unknown"]));
    await this.db.update(payout).set({ status: "failed" }).where(eq(payout.status, "sending"));
  }

  async cleanup(): Promise<void> {
    const { db } = this;
    if (this.payoutIds.length > 0) {
      await db
        .delete(payoutDisbursement)
        .where(inArray(payoutDisbursement.payoutId, this.payoutIds));
    }
    await db
      .delete(stripeRefundWatch)
      .where(inArray(stripeRefundWatch.stripeChargeId, this.chargeIds));
    // Held lines belong to no payout: remove them with their seller.
    for (const id of this.payoutIds) {
      await db.execute(sql`DELETE FROM payout_approval WHERE payout_id = ${id}::uuid`);
    }
    await db.delete(payoutLine).where(inArray(payoutLine.heldLegalEntityId, this.sellerIds));
    for (const id of this.payoutIds) {
      await db.delete(payoutLine).where(eq(payoutLine.payoutId, id));
    }
    await db.delete(payout).where(inArray(payout.id, this.payoutIds));
    await db.delete(payment).where(inArray(payment.lotId, this.lotIds));
    await db.delete(lot).where(inArray(lot.id, this.lotIds));
    await db
      .delete(legalEntity)
      .where(inArray(legalEntity.id, [...this.sellerIds, ...this.buyerIds]));
  }
}
