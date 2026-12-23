import type { IPaymentWriteRepository, PaymentRecord } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { mockDomainEventSink } from "../../test/domain-event-sink-mock.js";
import { InMemoryPaymentRefunds } from "../../test/in-memory-payment-refunds.js";
import type { IDomainEventSink } from "../domain-event-sink.js";
import type { IPayoutAdjustmentService } from "../interfaces/payout-adjustment.js";
import type { PaymentRefundReconcileService } from "./payment-refund-reconcile.service.js";
import {
  type RefundLedgerDeps,
  executePaymentRefundLedger,
  staffRefundBlocked,
  staffRefundablePence,
} from "./refund-execution.js";

const payment: PaymentRecord = {
  id: "pay-1",
  lotId: "lot-1",
  paidByUserId: "buyer-1",
  buyerLegalEntityId: "le-buyer",
  sellerLegalEntityId: "le-seller",
  amount: "100.00",
  platformFee: "5.00",
  status: "captured",
  stripePaymentIntentId: null,
  stripeChargeId: "ch_1",
  stripeRefundId: null,
  heldMoneyReceivedAt: null,
  createdAt: new Date(),
};

function baseDeps(
  overrides: Partial<RefundLedgerDeps> = {},
  status: PaymentRecord["status"] = "captured",
): RefundLedgerDeps {
  const tx = {} as never;
  return {
    payments: {
      findByIdInTransaction: vi.fn().mockResolvedValue({ ...payment, status }),
      applyRefundedInTransaction: vi.fn().mockResolvedValue(true),
    } as unknown as IPaymentWriteRepository,
    paymentRefunds: new InMemoryPaymentRefunds(),
    transactionRunner: {
      runInTransaction: vi.fn(async (fn: (t: never) => Promise<void>) => fn(tx)),
    } as never,
    domainEventSink: mockDomainEventSink(vi.fn().mockResolvedValue(undefined)),
    payoutAdjustments: null,
    paymentRefundReconcile: null,
    xeroPaymentRecorder: null,
    ...overrides,
  };
}

/** The in-memory record baseDeps wires in. */
const refundsOf = (deps: RefundLedgerDeps) => deps.paymentRefunds as InMemoryPaymentRefunds;

describe("executePaymentRefundLedger", () => {
  it("publishes admin_manual refund event without reason key", async () => {
    const publish = vi.fn().mockResolvedValue(undefined);
    const deps = baseDeps({
      domainEventSink: mockDomainEventSink(publish) as unknown as IDomainEventSink,
    });

    const result = await executePaymentRefundLedger(deps, {
      payment,
      adminUserId: "admin-1",
      stripeRefundId: "re_1",
      via: "admin_manual",
      sourceEventId: "admin_refund:pay-1",
      clawbackNote: "Admin refund: pay-1",
      logViaField: false,
      amountPence: 10_000,
    });

    expect(result.isOk()).toBe(true);
    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "payment.refunded",
        payload: {
          amount: "100.00",
          currency: "GBP",
          sellerLegalEntityId: "le-seller",
          via: "admin_manual",
          stripeRefundId: "re_1",
        },
      }),
    );
    expect(publish.mock.calls[0]?.[0]?.payload).not.toHaveProperty("reason");
  });

  it("publishes admin_manual_review refund event with seller_archived reason", async () => {
    const publish = vi.fn().mockResolvedValue(undefined);
    const deps = baseDeps({
      domainEventSink: mockDomainEventSink(publish) as unknown as IDomainEventSink,
    });

    const result = await executePaymentRefundLedger(deps, {
      payment,
      adminUserId: "admin-1",
      stripeRefundId: "re_1",
      via: "admin_manual_review",
      eventReason: "seller_archived",
      sourceEventId: "admin_manual_review_refund:pay-1",
      clawbackNote: "Manual review refund: pay-1",
      logViaField: true,
      amountPence: 10_000,
    });

    expect(result.isOk()).toBe(true);
    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({
          via: "admin_manual_review",
          reason: "seller_archived",
        }),
      }),
    );
  });

  it("keeps the staff member's written reason and the actor on a manual-review refund event", async () => {
    const publish = vi.fn().mockResolvedValue(undefined);
    const deps = baseDeps({
      domainEventSink: mockDomainEventSink(publish) as unknown as IDomainEventSink,
    });

    await executePaymentRefundLedger(deps, {
      payment,
      adminUserId: "admin-1",
      stripeRefundId: "re_1",
      via: "admin_manual_review",
      eventReason: "seller_archived",
      staffReason: "Seller archived before capture; buyer asked for the money back.",
      sourceEventId: "admin_manual_review_refund:pay-1",
      clawbackNote: "Manual review refund: pay-1",
      logViaField: true,
      amountPence: 10_000,
    });

    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: "admin-1",
        payload: expect.objectContaining({
          staffReason: "Seller archived before capture; buyer asked for the money back.",
        }),
      }),
    );
  });

  it("omits the staff reason when none is given", async () => {
    const publish = vi.fn().mockResolvedValue(undefined);
    const deps = baseDeps({
      domainEventSink: mockDomainEventSink(publish) as unknown as IDomainEventSink,
    });

    await executePaymentRefundLedger(deps, {
      payment,
      adminUserId: "admin-1",
      stripeRefundId: "re_1",
      via: "admin_manual",
      sourceEventId: "admin_refund:pay-1",
      clawbackNote: "Admin refund: pay-1",
      logViaField: false,
      amountPence: 10_000,
    });

    expect(publish.mock.calls[0]?.[0]?.payload).not.toHaveProperty("staffReason");
  });

  it("creates payout clawback with caller-provided sourceEventId and note", async () => {
    const addClawback = vi.fn().mockResolvedValue(undefined);
    const deps = baseDeps({
      payoutAdjustments: {
        addPaymentLineToOpenPayoutOrCreateClawback: addClawback,
      } as unknown as IPayoutAdjustmentService,
    });

    await executePaymentRefundLedger(deps, {
      payment,
      adminUserId: "admin-1",
      stripeRefundId: "re_1",
      via: "admin_manual",
      sourceEventId: "admin_refund:pay-1",
      clawbackNote: "Admin refund: pay-1",
      logViaField: false,
      amountPence: 10_000,
    });

    expect(addClawback).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceEventId: "admin_refund:pay-1:re_1",
        note: "Admin refund: pay-1",
        amount: "-100.00",
      }),
    );
  });

  it("gives each part refund of a payment its own payout line, so a second is never taken for a repeat of the first", async () => {
    const addClawback = vi.fn().mockResolvedValue(undefined);
    const deps = baseDeps({
      payoutAdjustments: {
        addPaymentLineToOpenPayoutOrCreateClawback: addClawback,
      } as unknown as IPayoutAdjustmentService,
    });
    const refund = (stripeRefundId: string, amountPence: number) => ({
      payment,
      adminUserId: "admin-1",
      stripeRefundId,
      via: "admin_manual" as const,
      sourceEventId: "admin_refund:pay-1",
      clawbackNote: "Admin refund: pay-1",
      logViaField: false,
      amountPence,
    });

    await executePaymentRefundLedger(deps, refund("re_a", 4_000));
    await executePaymentRefundLedger(deps, refund("re_b", 3_000));

    expect(addClawback.mock.calls.map(([line]) => [line.sourceEventId, line.amount])).toEqual([
      ["admin_refund:pay-1:re_a", "-40.00"],
      ["admin_refund:pay-1:re_b", "-30.00"],
    ]);
    expect(refundsOf(deps).entries.map((e) => [e.idempotencyKey, e.amountPence])).toEqual([
      ["admin_refund:pay-1:re_a", 4_000],
      ["admin_refund:pay-1:re_b", 3_000],
    ]);
  });

  it("enqueues reconcile and returns error when persist fails", async () => {
    const enqueue = vi.fn().mockResolvedValue(undefined);
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const deps = baseDeps({
      transactionRunner: {
        runInTransaction: vi.fn().mockRejectedValue(new Error("tx failed")),
      } as never,
      paymentRefundReconcile: { enqueue } as unknown as PaymentRefundReconcileService,
    });

    const result = await executePaymentRefundLedger(deps, {
      payment,
      adminUserId: "admin-1",
      stripeRefundId: "re_1",
      via: "admin_manual_review",
      eventReason: "seller_archived",
      sourceEventId: "admin_manual_review_refund:pay-1",
      clawbackNote: "Manual review refund: pay-1",
      logViaField: true,
      amountPence: 10_000,
    });

    expect(result.isErr()).toBe(true);
    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentId: "pay-1",
        payload: expect.objectContaining({ via: "admin_manual_review" }),
      }),
    );
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('"via":"admin_manual_review"'));
    consoleSpy.mockRestore();
  });

  describe("when finance's queue cannot take the refund", () => {
    const input = {
      payment,
      adminUserId: "admin-1",
      stripeRefundId: "re_2",
      via: "admin_manual" as const,
      sourceEventId: "admin_refund:pay-1",
      clawbackNote: "n",
      logViaField: false,
      amountPence: 4_000,
    };

    it("logs the whole refund before it queues, raises an alert, and answers the staff request without a bare error", async () => {
      const calls: string[] = [];
      const consoleSpy = vi.spyOn(console, "error").mockImplementation((line) => {
        calls.push(`log:${String(line)}`);
      });
      const enqueue = vi.fn(async () => {
        calls.push("enqueue");
        throw new Error("queue unavailable");
      });
      const deps = baseDeps({
        transactionRunner: {
          runInTransaction: vi.fn().mockRejectedValue(new Error("tx failed")),
        } as never,
        paymentRefundReconcile: { enqueue } as unknown as PaymentRefundReconcileService,
      });

      const result = await executePaymentRefundLedger(deps, input);

      expect(result._unsafeUnwrapErr().message).toMatch(/manual reconciliation required/);
      expect(calls[0]).toContain('"msg":"refund_db_persist_failed"');
      for (const field of [
        '"paymentId":"pay-1"',
        '"stripeRefundId":"re_2"',
        '"amountPence":4000',
        '"via":"admin_manual"',
        '"sellerLegalEntityId":"le-seller"',
      ]) {
        expect(calls[0]).toContain(field);
      }
      expect(calls[1]).toBe("enqueue");
      expect(calls.some((c) => c.includes('"msg":"refund_reconcile_queue_failed"'))).toBe(true);
      consoleSpy.mockRestore();
    });

    it("logs the refund and still says finance will review it when the flag cannot be written", async () => {
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const flagNotRecordable = vi.fn().mockRejectedValue(new Error("db down"));
      const deps = baseDeps({
        paymentRefundReconcile: { flagNotRecordable } as unknown as PaymentRefundReconcileService,
      });
      // Nothing left to refund: the refund cannot be recorded.
      await refundsOf(deps).recordInTransaction({} as never, {
        paymentId: "pay-1",
        idempotencyKey: "earlier",
        amountPence: 10_000,
        currency: "GBP",
        source: "card_webhook",
      });

      const result = await executePaymentRefundLedger(deps, input);

      const error = result._unsafeUnwrapErr();
      expect(error.status).toBe(409);
      expect(error.message).toMatch(/finance needs to review/i);
      const lines = consoleSpy.mock.calls.map(([line]) => String(line));
      expect(lines[0]).toContain('"msg":"refund_not_recordable"');
      expect(lines[0]).toContain('"amountPence":4000');
      expect(lines.some((l) => l.includes('"msg":"refund_reconcile_queue_failed"'))).toBe(true);
      consoleSpy.mockRestore();
    });
  });

  it("no-ops inside transaction when payment already refunded", async () => {
    const publish = vi.fn().mockResolvedValue(undefined);
    const deps = baseDeps(
      { domainEventSink: mockDomainEventSink(publish) as unknown as IDomainEventSink },
      "refunded",
    );

    const result = await executePaymentRefundLedger(deps, {
      payment,
      adminUserId: "admin-1",
      stripeRefundId: "re_1",
      via: "admin_manual",
      sourceEventId: "admin_refund:pay-1",
      clawbackNote: "Admin refund: pay-1",
      logViaField: false,
      amountPence: 10_000,
    });

    expect(result.isOk()).toBe(true);
    expect(publish).not.toHaveBeenCalled();
  });

  describe("the buyer-side refund record", () => {
    const input = (over: Partial<Parameters<typeof executePaymentRefundLedger>[1]> = {}) => ({
      payment,
      adminUserId: "admin-1",
      stripeRefundId: "re_1" as string | null,
      via: "admin_manual" as const,
      sourceEventId: "admin_refund:pay-1",
      clawbackNote: "Admin refund: pay-1",
      logViaField: false,
      amountPence: 10_000,
      ...over,
    });

    it("records the whole payment as refunded, keyed like its payout line, with the Stripe refund id kept", async () => {
      const deps = baseDeps();
      await executePaymentRefundLedger(deps, input());
      expect(refundsOf(deps).entries).toEqual([
        {
          paymentId: "pay-1",
          idempotencyKey: "admin_refund:pay-1:re_1",
          stripeRefundId: "re_1",
          amountPence: 10_000,
          currency: "GBP",
          source: "staff",
        },
      ]);
    });

    it("keys the record by the source event id when Stripe gave no refund id", async () => {
      const deps = baseDeps();
      await executePaymentRefundLedger(deps, input({ stripeRefundId: null }));
      expect(refundsOf(deps).entries.map((e) => e.idempotencyKey)).toEqual(["admin_refund:pay-1"]);
    });

    it("records the refund of a payment with no seller, which has no payout line to reverse", async () => {
      const addLine = vi.fn();
      const deps = baseDeps({
        payoutAdjustments: {
          addPaymentLineToOpenPayoutOrCreateClawback: addLine,
        } as unknown as IPayoutAdjustmentService,
      });
      const noSeller = { ...payment, sellerLegalEntityId: null } as unknown as PaymentRecord;
      const result = await executePaymentRefundLedger(deps, input({ payment: noSeller }));
      expect(result.isOk()).toBe(true);
      expect(addLine).not.toHaveBeenCalled();
      expect(await refundsOf(deps).sumRefundedPence("pay-1")).toEqual({
        pence: 10_000,
        otherCurrencies: [],
      });
    });

    it("records the refund when there is no payout adjustment service at all", async () => {
      const deps = baseDeps({ payoutAdjustments: null });
      await executePaymentRefundLedger(deps, input());
      expect((await refundsOf(deps).sumRefundedPence("pay-1")).pence).toBe(10_000);
    });

    it("records a refund once when the same one is reported again", async () => {
      const deps = baseDeps();
      await executePaymentRefundLedger(deps, input());
      await executePaymentRefundLedger(deps, input());
      expect(refundsOf(deps).entries).toHaveLength(1);
      expect((await refundsOf(deps).sumRefundedPence("pay-1")).pence).toBe(10_000);
    });

    it("locks the payment before it applies the refund and records it", async () => {
      const deps = baseDeps();
      await executePaymentRefundLedger(deps, input());
      expect(refundsOf(deps).calls).toEqual(["lock:pay-1", "sum:pay-1", "record:pay-1"]);
    });

    it("records nothing for a payment that was already refunded", async () => {
      const deps = baseDeps({}, "refunded");
      const result = await executePaymentRefundLedger(deps, input());
      expect(result.isOk()).toBe(true);
      expect(refundsOf(deps).entries).toEqual([]);
    });

    it("records it in the transaction that publishes the event", async () => {
      const order: string[] = [];
      const deps = baseDeps({
        paymentRefunds: {
          recordInTransaction: vi.fn(async () => {
            order.push("record");
            return true;
          }),
          lockPaymentInTransaction: vi.fn(async () => {
            order.push("lock");
            return true;
          }),
          sumRefundedPenceInTransaction: vi.fn(async () => ({ pence: 0, otherCurrencies: [] })),
          sumUnrecordedRefundPenceInTransaction: vi.fn(async () => 0),
          sumLiveBankRefundPenceInTransaction: vi.fn(async () => 0),
          hasStripeRefundInTransaction: vi.fn(async () => false),
        },
        domainEventSink: mockDomainEventSink(
          vi.fn(async () => {
            order.push("publish");
          }),
        ) as unknown as IDomainEventSink,
      });
      await executePaymentRefundLedger(deps, input());
      expect(order).toEqual(["lock", "record", "publish"]);
    });
  });
});

describe("executePaymentRefundLedger caps", () => {
  const staffInput = (amountPence = 10_000) => ({
    payment,
    adminUserId: "admin-1",
    stripeRefundId: "re_1",
    via: "admin_manual" as const,
    sourceEventId: "admin_refund:pay-1",
    clawbackNote: "n",
    logViaField: false,
    amountPence,
  });
  const cardRefund = (deps: RefundLedgerDeps, amountPence: number, source = "card_webhook") =>
    refundsOf(deps).recordInTransaction({} as never, {
      paymentId: "pay-1",
      idempotencyKey: `earlier:${amountPence}`,
      amountPence,
      currency: "GBP",
      source: source as "card_webhook",
    });

  it("never records more than what is left of the payment, and says so without queueing a retry", async () => {
    const enqueue = vi.fn();
    const flagNotRecordable = vi.fn();
    const deps = baseDeps({
      paymentRefundReconcile: {
        enqueue,
        flagNotRecordable,
      } as unknown as PaymentRefundReconcileService,
    });
    await cardRefund(deps, 9_000);
    const publish = vi.fn();
    deps.domainEventSink = mockDomainEventSink(publish) as unknown as IDomainEventSink;

    const result = await executePaymentRefundLedger(deps, staffInput(2_000));

    expect(result.isErr()).toBe(true);
    const error = result._unsafeUnwrapErr();
    expect(error.status).toBe(409);
    expect(error.message).toMatch(/above what the payment captured/);
    expect(error.message).not.toMatch(/local ledger update failed/);
    expect(refundsOf(deps).entries).toHaveLength(1);
    expect(publish).not.toHaveBeenCalled();
    expect(enqueue).not.toHaveBeenCalled();
    expect(flagNotRecordable).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentId: "pay-1",
        stripeRefundId: "re_1",
        kind: "exceeds_payment",
      }),
    );
  });

  it("is done when a card refund event recorded the whole refund first (single invoice)", async () => {
    const enqueue = vi.fn();
    const publish = vi.fn();
    const deps = baseDeps(
      {
        paymentRefundReconcile: { enqueue } as unknown as PaymentRefundReconcileService,
        domainEventSink: mockDomainEventSink(publish) as unknown as IDomainEventSink,
      },
      "refunded",
    );
    await cardRefund(deps, 10_000);

    const result = await executePaymentRefundLedger(deps, staffInput(10_000));

    expect(result.isOk()).toBe(true);
    expect(refundsOf(deps).entries).toHaveLength(1);
    expect(publish).not.toHaveBeenCalled();
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("is done when the group's refund event recorded this invoice's refund first (Pay several)", async () => {
    const enqueue = vi.fn();
    const deps = baseDeps(
      { paymentRefundReconcile: { enqueue } as unknown as PaymentRefundReconcileService },
      "refunded",
    );
    await cardRefund(deps, 10_000, "group_webhook");

    const result = await executePaymentRefundLedger(deps, {
      ...staffInput(10_000),
      payment: { ...payment, paymentGroupId: "group-1" },
    });

    expect(result.isOk()).toBe(true);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("is done when the Stripe refund is already on the record, even if the payment is not marked refunded", async () => {
    const deps = baseDeps();
    await refundsOf(deps).recordInTransaction({} as never, {
      paymentId: "pay-1",
      idempotencyKey: "admin_refund:pay-1",
      stripeRefundId: "re_1",
      amountPence: 10_000,
      currency: "GBP",
      source: "staff",
    });

    const result = await executePaymentRefundLedger(deps, staffInput(10_000));

    expect(result.isOk()).toBe(true);
    expect(refundsOf(deps).entries).toHaveLength(1);
  });

  it("refuses to measure what is left when a refund in another currency is on the record", async () => {
    const deps = baseDeps();
    await refundsOf(deps).recordInTransaction({} as never, {
      paymentId: "pay-1",
      idempotencyKey: "usd",
      amountPence: 500,
      currency: "USD",
      source: "card_webhook",
    });

    const result = await executePaymentRefundLedger(deps, staffInput(10_000));

    expect(result._unsafeUnwrapErr().status).toBe(409);
    expect(result._unsafeUnwrapErr().message).toMatch(/different currency/);
    expect(refundsOf(deps).entries).toHaveLength(1);
  });

  it("still queues a retry when the ledger itself fails", async () => {
    const enqueue = vi.fn();
    const deps = baseDeps({
      paymentRefundReconcile: { enqueue } as unknown as PaymentRefundReconcileService,
      transactionRunner: {
        runInTransaction: vi.fn().mockRejectedValue(new Error("connection lost")),
      } as never,
    });

    const result = await executePaymentRefundLedger(deps, staffInput(10_000));

    expect(result._unsafeUnwrapErr().status).toBe(500);
    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentId: "pay-1",
        payload: expect.objectContaining({ amount: "100.00" }),
      }),
    );
  });
});

describe("staffRefundablePence and direct bank refunds", () => {
  it("takes live direct bank refunds off what Stripe may refund, under the payment's lock", async () => {
    const deps = baseDeps();
    refundsOf(deps).bankRefundPence.set(payment.id, 4_000);
    const refundable = await staffRefundablePence(deps, payment);
    expect(refundable).toEqual({
      kind: "refundable",
      pence: 6_000,
      unrecordedPence: 0,
      bankRefundPence: 4_000,
    });
    const calls = refundsOf(deps).calls;
    expect(calls.indexOf(`lock:${payment.id}`)).toBeLessThan(calls.indexOf(`bank:${payment.id}`));
  });

  it("refuses a Stripe refund of money a bank refund already covers, and says why", async () => {
    const deps = baseDeps();
    refundsOf(deps).bankRefundPence.set(payment.id, 10_000);
    const refundable = await staffRefundablePence(deps, payment);
    const blocked = staffRefundBlocked(refundable);
    expect(blocked?.status).toBe(409);
    expect(blocked?.message).toMatch(/bank refund of this payment/);
  });

  it("leaves the whole amount refundable when no bank refund is live", async () => {
    const refundable = await staffRefundablePence(baseDeps(), payment);
    expect(refundable).toMatchObject({ kind: "refundable", pence: 10_000, bankRefundPence: 0 });
    expect(staffRefundBlocked(refundable)).toBeNull();
  });
});
