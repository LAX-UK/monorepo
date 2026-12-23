import type Stripe from "stripe";
import { describe, expect, it, vi } from "vitest";
import { UnappliedMoneyRefundHandler } from "./unapplied-money-refund.handler.js";

vi.mock("../../lib/stripe-processed-event.js", () => ({
  tryClaimProcessedStripeEvent: vi.fn().mockResolvedValue({ claimed: true }),
}));

const event = { id: "evt_1" } as Stripe.Event;
const charge = { id: "ch_1", amount: 10_000, payment_intent: "pi_1" } as Stripe.Charge;

const task = (dedupeKey: string, paymentId: string | null) => ({ dedupeKey, paymentId });

function setup(read: unknown[][], underLocks: unknown[][]) {
  const calls: string[] = [];
  const transactions = { n: 0 };
  const reader = {
    listOpenByChargeId: vi.fn(async () => read[0]),
    listOpen: vi.fn(async () => underLocks[Math.min(transactions.n - 1, underLocks.length - 1)]),
    isChargeOfPaidInvoice: vi.fn(async () => false),
    wasEverUnapplied: vi.fn(async () => true),
    lockKey: vi.fn(async (_tx: unknown, key: string) => {
      calls.push(`key:${key}`);
    }),
  };
  const handler = new UnappliedMoneyRefundHandler({
    transactionRunner: {
      runInTransaction: async (fn: (tx: unknown) => Promise<unknown>) => {
        transactions.n += 1;
        calls.push(`tx${transactions.n}`);
        return fn({});
      },
    } as never,
    reader: reader as never,
    paymentRefunds: {
      lockPaymentInTransaction: vi.fn(async (_tx: unknown, id: string) => {
        calls.push(`payment:${id}`);
        return true;
      }),
    },
    recorder: { resolveRefundedCharge: vi.fn(), markRefundSeen: vi.fn() },
    chargeRefunds: { listChargeRefunds: vi.fn(async () => []) },
  });
  return { handler, calls, reader };
}

describe("UnappliedMoneyRefundHandler lock order", () => {
  it("locks every payment, sorted, before any task key, sorted", async () => {
    const tasks = [task("k-b", "pay-2"), task("k-a", "pay-1"), task("k-c", "pay-1")];
    const { handler, calls } = setup([tasks], [tasks]);

    await handler.handle(event, charge);

    expect(calls).toEqual([
      "tx1",
      "payment:pay-1",
      "payment:pay-2",
      "key:k-a",
      "key:k-b",
      "key:k-c",
    ]);
  });

  it("when a task opened since the first read, locks the whole set again in order, never one lock late", async () => {
    const first = [task("k-b", "pay-2")];
    // Under the locks a task for an earlier payment and an earlier key is found.
    const now = [task("k-b", "pay-2"), task("k-a", "pay-1")];
    const { handler, calls } = setup([first], [now, now]);

    const result = await handler.handle(event, charge);

    expect(result).toMatchObject({ action: "unapplied_money_refunded" });
    expect(calls).toEqual([
      "tx1",
      "payment:pay-2",
      "key:k-b",
      // The first attempt wrote nothing and ended; the second takes everything, in order.
      "tx2",
      "payment:pay-1",
      "payment:pay-2",
      "key:k-a",
      "key:k-b",
    ]);
  });

  it("fails the webhook for Stripe to retry when the set is still changing on the second attempt", async () => {
    const { handler } = setup(
      [[task("k-a", "pay-1")]],
      [[task("k-b", "pay-2")], [task("k-c", "pay-3")]],
    );

    await expect(handler.handle(event, charge)).rejects.toThrow(
      "unapplied_money_tasks_changed_while_locking",
    );
  });
});
