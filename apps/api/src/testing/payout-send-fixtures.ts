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
import { PayoutSendService, PayoutTransferConfirmation } from "@auction/finance-runtime";
import {
  DrizzlePayoutRepository,
  DrizzlePayoutSendRepository,
  DrizzleTransactionRunner,
} from "@auction/persistence/repositories";
import { eq, inArray } from "drizzle-orm";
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
export type CreateBehaviour = "ok" | "refuse" | "lose_response" | "drop_request" | "balance_short";

/**
 * An in-memory Stripe: it lists transfers by group, makes a transfer once per idempotency key,
 * knows each charge's amount and refunds, and can misbehave per request. It never leaves the
 * process.
 */
export class FakeStripe {
  readonly transfers: FakeTransfer[] = [];
  readonly creates: Array<{ key: string; params: Record<string, unknown> }> = [];
  private readonly byKey = new Map<string, FakeTransfer>();
  readonly charges = new Map<string, { amount: number; refunded: number }>();
  /** Decides what happens to the create request for these params; defaults to ok. */
  behave: (params: { amount: number; metadata: Record<string, string> }) => CreateBehaviour = () =>
    "ok";
  /** A slow Stripe, so a second caller has time to reach a lock. */
  delayMs = 0;

  readonly client = {
    charges: {
      retrieve: async (id: string) => {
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
        if (behaviour === "balance_short") {
          throw new Stripe.errors.StripeInvalidRequestError({
            type: "invalid_request_error",
            code: "balance_insufficient",
            message: "Insufficient funds in Stripe account",
          } as never);
        }
        const transfer: FakeTransfer = {
          ...params,
          id: `tr_fake_${this.transfers.length + 1}`,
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
  ) {}

  /** A scheduled payout of one seller with a sale of £100.00 (net £95.00) for each amount given. */
  async payoutWithSales(amountsPounds: number[] = [100]): Promise<SeededPayout> {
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
    const total = amountsPounds.reduce((sum, a) => sum + a, 0);
    const [created] = await db
      .insert(payout)
      .values({
        legalEntityId: sellerId,
        periodStart: new Date(0),
        periodEnd: now,
        grossAmount: total.toFixed(2),
        platformFee: (total * 0.05).toFixed(2),
        stripeFee: "0.00",
        netAmount: (total * 0.95).toFixed(2),
        currency: "GBP",
        status: "scheduled",
      })
      .returning({ id: payout.id });
    const payoutId = created?.id as string;
    this.payoutIds.push(payoutId);
    const sales: SeededSale[] = [];
    for (const [i, pounds] of amountsPounds.entries()) {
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
          amount: pounds.toFixed(2),
          platformFee: (pounds * 0.05).toFixed(2),
          status: "captured",
          stripeChargeId: chargeId,
        })
        .returning({ id: payment.id });
      const [line] = await db
        .insert(payoutLine)
        .values({
          payoutId,
          paymentId: paid?.id as string,
          amount: pounds.toFixed(2),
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

export type RecordedEvent = { eventType: string; aggregateId: string; payload: unknown };

/** The send service on a real database and a fake Stripe, with the events it wrote. */
export function buildSendService(db: Database, stripe: FakeStripe) {
  const runner = new DrizzleTransactionRunner(db);
  const events: RecordedEvent[] = [];
  const sink = {
    withTx: () => ({
      publish: async (event: RecordedEvent) => {
        events.push(event);
      },
    }),
  };
  const sendRepoForTx = (tx: Database) => new DrizzlePayoutSendRepository(tx);
  const payoutRepoForTx = (tx: Database) => new DrizzlePayoutRepository(tx);
  const service = new PayoutSendService({
    log: { warn: () => {}, error: () => {}, info: () => {} } as never,
    runner,
    payoutRepo: new DrizzlePayoutRepository(db),
    payoutRepoForTx,
    sendRepo: new DrizzlePayoutSendRepository(db),
    sendRepoForTx,
    connectRepo: {
      findLegalEntityById: async () => ({
        stripeConnectAccountId: "acct_fake4821",
        stripeConnectPayoutsEnabled: true,
        stripeConnectRequirementsCurrentlyDue: [],
        stripeConnectRequirementsErrors: [],
        stripeConnectDisabledReason: null,
      }),
      findStripeChargeIdByPaymentId: async () => null,
    } as never,
    accountSync: { syncAccountFromStripe: async () => ({ ready: true }) } as never,
    stripeFactory: { get: () => stripe.client as never },
    events: sink as never,
    // The fake answers at once; waiting between repeats would only slow the tests.
    retry: (run) => run(),
  });
  const confirmation = new PayoutTransferConfirmation({
    runner,
    payoutRepoForTx,
    sendRepoForTx,
    events: sink as never,
  });
  return { service, confirmation, events, runner, repo: new DrizzlePayoutRepository(db) };
}
