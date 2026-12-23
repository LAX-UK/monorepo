import type Stripe from "stripe";
import { describe, expect, it, vi } from "vitest";
import { tryClaimProcessedStripeEvent } from "../../lib/stripe-processed-event.js";
import { PaymentIntentSucceededHandler } from "./payment-intent-succeeded.handler.js";
import type { StripePaymentWebhookDeps } from "./payment-webhook-lookup.js";

vi.mock("../../lib/stripe-processed-event.js", () => ({
  tryClaimProcessedStripeEvent: vi.fn().mockResolvedValue({ claimed: true }),
}));

const event = { id: "evt_1" } as Stripe.Event;
const intent = {
  id: "pi_1",
  amount: 10_000,
  currency: "gbp",
  metadata: { paymentId: "pay-1" },
  latest_charge: "ch_1",
} as unknown as Stripe.PaymentIntent;

function setup(
  opts: {
    commitFails?: boolean;
    afterCommitFails?: boolean;
    captureApplied?: boolean;
    rows?: Record<string, unknown>[];
    /** The refunds Stripe lists on the intent's charge. */
    refunds?: { amountPence: number; status: string }[];
    /** Makes the read of the charge's refunds fail. */
    listFails?: boolean;
  } = {},
) {
  const order: string[] = [];
  const afterCommit = vi.fn(async () => {
    order.push("afterCommit");
    if (opts.afterCommitFails) throw new Error("receipt failed");
  });
  const report = vi.fn();
  const capture = vi.fn(async () => {
    order.push("capture");
    return opts.captureApplied === false ? { captured: false } : { captured: true, afterCommit };
  });
  const record = vi.fn(async (..._args: unknown[]) => {});
  const listChargeRefunds = vi.fn(async (chargeId: string) => {
    if (opts.listFails) throw new Error("stripe unavailable");
    return (opts.refunds ?? []).map((r, i) => ({
      id: `re_${i}`,
      chargeId,
      paymentId: null,
      deliveryQuoteId: null,
      createdSeconds: i,
      ...r,
    }));
  });
  const rows = [...(opts.rows ?? [])];
  const runInTransaction = vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
    const result = await fn({});
    order.push("commit");
    if (opts.commitFails) throw new Error("commit failed");
    return result;
  });
  const deps = {
    transactionRunner: { runInTransaction },
    paymentWebhookLookup: {},
    paymentRefunds: { lockPaymentInTransaction: vi.fn(async () => true) },
    payments: (() => {
      const findById = vi.fn(async () =>
        rows.length > 1
          ? rows.shift()
          : (rows[0] ?? { id: "pay-1", amount: "100.00", status: "pending" }),
      );
      return { findById, findByIdInTransaction: findById };
    })(),
    unappliedMoney: { record },
    paymentCapture: { capture },
    paymentEligibility: null,
    errorReporter: { report },
    chargeRefunds: { listChargeRefunds },
    domainEventSink: { withTx: () => ({ publish: vi.fn(async () => {}) }) },
  } as unknown as StripePaymentWebhookDeps;
  return {
    handler: new PaymentIntentSucceededHandler(deps),
    order,
    afterCommit,
    capture,
    report,
    record,
    listChargeRefunds,
    runInTransaction,
  };
}

describe("PaymentIntentSucceededHandler capture ordering", () => {
  it("runs the capture's follow-up work only after the transaction commits", async () => {
    const { handler, order, capture } = setup();

    const result = await handler.handle(event, intent);

    expect(result).toEqual({ processed: true, action: "payment_intent_succeeded" });
    expect(capture).toHaveBeenCalledWith(expect.objectContaining({ tx: {}, requireApply: true }));
    expect(order).toEqual(["capture", "commit", "afterCommit"]);
  });

  it("never runs it when the transaction fails to commit", async () => {
    const { handler, afterCommit } = setup({ commitFails: true });

    await expect(handler.handle(event, intent)).rejects.toThrow("commit failed");

    expect(afterCommit).not.toHaveBeenCalled();
  });

  it("answers success and reports when the follow-up work fails after the commit", async () => {
    const { handler, order, report } = setup({ afterCommitFails: true });

    await expect(handler.handle(event, intent)).resolves.toEqual({
      processed: true,
      action: "payment_intent_succeeded",
    });

    expect(order).toEqual(["capture", "commit", "afterCommit"]);
    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({ code: "payment_after_capture_failed", severity: "error" }),
    );
  });
});

describe("PaymentIntentSucceededHandler currency", () => {
  it("records an intent in another currency as unapplied and never captures it", async () => {
    const { handler, capture, record } = setup({
      rows: [
        { id: "pay-1", amount: "100.00", status: "pending" },
        { id: "pay-1", amount: "100.00", status: "pending" },
      ],
    });

    const result = await handler.handle(event, {
      ...intent,
      currency: "usd",
    } as Stripe.PaymentIntent);

    expect(result).toMatchObject({ action: "unapplied_money_recorded", reason: "amount_mismatch" });
    expect(capture).not.toHaveBeenCalled();
    expect(record).toHaveBeenCalledOnce();
  });
});

describe("PaymentIntentSucceededHandler when the capture applies nothing", () => {
  const row = (status: string, extra: Record<string, unknown> = {}) => ({
    id: "pay-1",
    amount: "100.00",
    status,
    ...extra,
  });

  it("records other money as unapplied instead of swallowing it", async () => {
    const { handler, record } = setup({
      captureApplied: false,
      rows: [row("pending"), row("pending")],
    });

    const result = await handler.handle(event, intent);

    expect(result).toMatchObject({
      action: "unapplied_money_recorded",
      reason: "invoice_already_paid",
    });
    expect(record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ reason: "invoice_already_paid", stripePaymentIntentId: "pi_1" }),
      null,
      { countedPence: 0, unsettledPence: 0 },
    );
  });

  it("treats money the invoice already holds as a replay", async () => {
    const { handler, record } = setup({
      captureApplied: false,
      rows: [row("pending"), row("captured", { stripePaymentIntentId: "pi_1" })],
    });

    await expect(handler.handle(event, intent)).resolves.toEqual({
      processed: true,
      action: "payment_intent_succeeded",
    });
    expect(record).not.toHaveBeenCalled();
  });
});

describe("PaymentIntentSucceededHandler for an invoice in manual review", () => {
  const review = (extra: Record<string, unknown> = {}) => ({
    id: "pay-1",
    amount: "100.00",
    status: "requires_manual_review",
    ...extra,
  });
  const setupReview = (
    locked: Record<string, unknown>,
    paymentEligibility: StripePaymentWebhookDeps["paymentEligibility"] = null,
  ) => {
    const applyHeldMoneyInTransaction = vi.fn(async () => true);
    const capture = vi.fn();
    const record = vi.fn();
    const deps = {
      transactionRunner: { runInTransaction: async (fn: (tx: unknown) => unknown) => fn({}) },
      paymentWebhookLookup: {},
      paymentRefunds: { lockPaymentInTransaction: vi.fn(async () => true) },
      payments: {
        findById: vi.fn(async () => locked),
        findByIdInTransaction: vi.fn(async () => locked),
        applyHeldMoneyInTransaction,
      },
      domainEventSink: { withTx: () => ({ publish: vi.fn() }) },
      unappliedMoney: { record },
      paymentCapture: { capture },
      paymentEligibility,
    } as unknown as StripePaymentWebhookDeps;
    return {
      handler: new PaymentIntentSucceededHandler(deps),
      applyHeldMoneyInTransaction,
      capture,
      record,
      deps,
    };
  };

  it("keeps money for the intent the checkout wrote on the row at creation, never capturing it", async () => {
    const { handler, applyHeldMoneyInTransaction, capture } = setupReview(
      review({ stripePaymentIntentId: "pi_1", stripeChargeId: null }),
    );

    const result = await handler.handle(event, intent);

    expect(result.action).toBe("payment_intent_succeeded_held");
    expect(capture).not.toHaveBeenCalled();
    expect(applyHeldMoneyInTransaction).toHaveBeenCalledOnce();
  });

  it("keeps money for a pending invoice whose payer was put on an AML hold after checkout opened", async () => {
    const { handler, applyHeldMoneyInTransaction, capture, deps } = setupReview(
      review({ status: "pending", buyerId: "buyer-1", buyerLegalEntityId: "le-1" }),
      { captureBlock: vi.fn(async () => ({ kind: "held" as const, reason: "aml_hold" as const })) },
    );

    const result = await handler.handle(event, intent);

    expect(result.action).toBe("payment_intent_succeeded_held");
    expect(capture).not.toHaveBeenCalled();
    expect(applyHeldMoneyInTransaction).toHaveBeenCalledOnce();
    expect(deps.paymentEligibility?.captureBlock).toHaveBeenCalledWith(
      expect.objectContaining({ payerUserId: "buyer-1", alsoUserIds: ["buyer-1"] }),
    );
  });

  it("records another intent's money as unapplied when the invoice holds a different intent", async () => {
    const { handler, record, capture } = setupReview(review({ stripePaymentIntentId: "pi_other" }));
    const result = await handler.handle(event, intent);
    expect(result.action).toBe("unapplied_money_recorded");
    expect(record).toHaveBeenCalledOnce();
    expect(capture).not.toHaveBeenCalled();
  });

  it("treats a replay of money the review invoice already holds as a no-op", async () => {
    const { handler, applyHeldMoneyInTransaction, record, capture } = setupReview(
      review({ stripePaymentIntentId: "pi_1", stripeChargeId: "ch_1" }),
    );
    const result = await handler.handle(event, {
      ...intent,
      latest_charge: "ch_1",
    } as typeof intent);
    expect(result.action).toBe("payment_intent_succeeded_held");
    expect(applyHeldMoneyInTransaction).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
    expect(capture).not.toHaveBeenCalled();
  });
});

describe("PaymentIntentSucceededHandler refund seen before the money was reported", () => {
  const cancelled = { id: "pay-1", amount: "100.00", status: "cancelled" };
  const recordedWith = (record: ReturnType<typeof setup>["record"]) =>
    expect(record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ reason: "invoice_cancelled", stripeChargeId: "ch_1" }),
      null,
      expect.anything(),
    );

  it("lists the charge's refunds when Stripe sent only its id, and passes what went back and what is pending", async () => {
    const { handler, record, listChargeRefunds } = setup({
      rows: [cancelled],
      refunds: [
        { amountPence: 4_000, status: "succeeded" },
        { amountPence: 2_500, status: "pending" },
        { amountPence: 1_000, status: "failed" },
      ],
    });

    await handler.handle(event, intent);

    expect(listChargeRefunds).toHaveBeenCalledWith("ch_1");
    recordedWith(record);
    expect(record.mock.calls[0]?.[3]).toEqual({ countedPence: 4_000, unsettledPence: 2_500 });
  });

  it("does not take an expanded charge's amount_refunded, which includes pending refunds", async () => {
    const { handler, record, listChargeRefunds } = setup({
      rows: [cancelled],
      refunds: [{ amountPence: 10_000, status: "pending" }],
    });
    const expanded = {
      ...intent,
      latest_charge: { id: "ch_1", amount_refunded: 10_000 },
    } as unknown as Stripe.PaymentIntent;

    await handler.handle(event, expanded);

    expect(listChargeRefunds).toHaveBeenCalledWith("ch_1");
    expect(record.mock.calls[0]?.[3]).toEqual({ countedPence: 0, unsettledPence: 10_000 });
  });

  it("reads the refunds outside the transaction, before the event is claimed", async () => {
    const { handler, order, listChargeRefunds } = setup({ rows: [cancelled] });
    listChargeRefunds.mockImplementationOnce(async () => {
      order.push("list");
      return [];
    });
    await handler.handle(event, intent);
    expect(order[0]).toBe("list");
  });

  it("reads them for an invoice that looks payable too: its status can move before the lock", async () => {
    // Two checkouts paid at once: both webhooks see 'pending' here, and the second finds the
    // invoice already paid once it holds the lock. It still has the refunds it needs.
    const { handler, record, listChargeRefunds } = setup({
      rows: [
        { id: "pay-1", amount: "100.00", status: "pending" },
        { id: "pay-1", amount: "100.00", status: "captured", stripePaymentIntentId: "pi_other" },
      ],
      refunds: [{ amountPence: 10_000, status: "succeeded" }],
    });

    const result = await handler.handle(event, intent);

    expect(listChargeRefunds).toHaveBeenCalledWith("ch_1");
    expect(result).toMatchObject({
      action: "unapplied_money_recorded",
      reason: "invoice_already_paid",
    });
    expect(record.mock.calls[0]?.[3]).toEqual({ countedPence: 10_000, unsettledPence: 0 });
  });

  it("fails before the event is claimed when the refunds cannot be read, recording nothing", async () => {
    vi.mocked(tryClaimProcessedStripeEvent).mockClear();
    const { handler, record, capture, runInTransaction } = setup({
      rows: [cancelled],
      listFails: true,
    });

    await expect(handler.handle(event, intent)).rejects.toThrow("stripe unavailable");

    expect(runInTransaction).not.toHaveBeenCalled();
    expect(tryClaimProcessedStripeEvent).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
    expect(capture).not.toHaveBeenCalled();
  });
});
