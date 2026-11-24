import type Stripe from "stripe";
import { describe, expect, it, vi } from "vitest";
import { PaymentIntentSucceededHandler } from "./payment-intent-succeeded.handler.js";
import type { StripePaymentWebhookDeps } from "./payment-webhook-lookup.js";

vi.mock("../../lib/stripe-processed-event.js", () => ({
  tryClaimProcessedStripeEvent: vi.fn().mockResolvedValue({ claimed: true }),
}));

const event = { id: "evt_1" } as Stripe.Event;
const intent = {
  id: "pi_1",
  amount: 10_000,
  metadata: { paymentId: "pay-1" },
  latest_charge: "ch_1",
} as unknown as Stripe.PaymentIntent;

function setup(
  opts: {
    commitFails?: boolean;
    afterCommitFails?: boolean;
    captureApplied?: boolean;
    rows?: Record<string, unknown>[];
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
  const record = vi.fn(async () => {});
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
    payments: {
      findById: vi.fn(async () =>
        rows.length > 1
          ? rows.shift()
          : (rows[0] ?? { id: "pay-1", amount: "100.00", status: "pending" }),
      ),
    },
    unappliedMoney: { record },
    paymentCapture: { capture },
    paymentEligibility: null,
    errorReporter: { report },
  } as unknown as StripePaymentWebhookDeps;
  return {
    handler: new PaymentIntentSucceededHandler(deps),
    order,
    afterCommit,
    capture,
    report,
    record,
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
      rows: [
        row("pending"),
        row("pending"),
        row("captured", { stripePaymentIntentId: "pi_other" }),
      ],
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
    );
  });

  it("treats money the invoice already holds as a replay", async () => {
    const { handler, record } = setup({
      captureApplied: false,
      rows: [row("pending"), row("pending"), row("captured", { stripePaymentIntentId: "pi_1" })],
    });

    await expect(handler.handle(event, intent)).resolves.toEqual({
      processed: true,
      action: "payment_intent_succeeded",
    });
    expect(record).not.toHaveBeenCalled();
  });
});
