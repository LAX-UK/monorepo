import type { Database } from "@auction/db";
import {
  type IPaymentRefundReconcileRepository,
  PAYMENT_REFUND_RECONCILE_MAX_ATTEMPTS,
} from "@auction/persistence/interfaces";
import type { IPaymentWriteRepository } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { mockDomainEventSink } from "../../test/domain-event-sink-mock.js";
import { InMemoryPaymentRefunds } from "../../test/in-memory-payment-refunds.js";
import { transactionRunnerFromDb } from "../../test/transaction-runner-from-db.js";
import { PaymentRefundReconcileService } from "./payment-refund-reconcile.service.js";

describe("PaymentRefundReconcileService", () => {
  it("marks reconciled only when payment status becomes refunded", async () => {
    const payments = {
      applyRefundedInTransaction: vi.fn().mockResolvedValue(true),
      findByIdInTransaction: vi
        .fn()
        .mockResolvedValue({ id: "pay-1", amount: "100.00", status: "captured" }),
    } as unknown as IPaymentWriteRepository;
    const repo = {
      listPending: vi.fn().mockResolvedValue([
        {
          paymentId: "pay-1",
          stripeRefundId: "re_1",
          adminUserId: "admin-1",
          attempts: 0,
          payload: {
            sellerLegalEntityId: "le-1",
            amount: "100.00",
            via: "admin_manual",
          },
        },
      ]),
      markReconciled: vi.fn(),
      markFailed: vi.fn(),
    } as unknown as IPaymentRefundReconcileRepository;
    const db = {
      transaction: vi.fn(async (fn: (tx: Database) => Promise<void>) => fn({} as Database)),
    } as unknown as Database;
    const paymentRefunds = new InMemoryPaymentRefunds();
    const svc = new PaymentRefundReconcileService(
      transactionRunnerFromDb(db),
      payments,
      null,
      mockDomainEventSink(vi.fn()),
      repo,
      paymentRefunds,
    );

    const result = await svc.replayPending(5);
    expect(result).toEqual({ attempted: 1, reconciled: 1 });
    expect(repo.markReconciled).toHaveBeenCalledWith("pay-1");
    expect(paymentRefunds.entries).toEqual([
      {
        paymentId: "pay-1",
        idempotencyKey: "admin_refund_reconcile:pay-1",
        stripeRefundId: "re_1",
        amountPence: 10_000,
        currency: "GBP",
        source: "staff",
      },
    ]);
  });

  it("locks the payment first and keeps the Stripe refund id beside the payout line's key", async () => {
    const paymentRefunds = new InMemoryPaymentRefunds();
    const svc = new PaymentRefundReconcileService(
      transactionRunnerFromDb({
        transaction: vi.fn(async (fn: (tx: Database) => Promise<void>) => fn({} as Database)),
      } as unknown as Database),
      {
        applyRefundedInTransaction: vi.fn().mockResolvedValue(true),
        findByIdInTransaction: vi
          .fn()
          .mockResolvedValue({ id: "pay-1", amount: "10.00", status: "captured" }),
      } as unknown as IPaymentWriteRepository,
      null,
      mockDomainEventSink(vi.fn()),
      {
        listPending: vi.fn().mockResolvedValue([
          {
            paymentId: "pay-1",
            stripeRefundId: "re_9",
            adminUserId: "a",
            attempts: 0,
            payload: { sellerLegalEntityId: null, amount: "10.00", via: "admin_manual" },
          },
        ]),
        markReconciled: vi.fn(),
        markFailed: vi.fn(),
      } as unknown as IPaymentRefundReconcileRepository,
      paymentRefunds,
    );
    await svc.replayPending(5);
    expect(paymentRefunds.calls).toEqual(["lock:pay-1", "sum:pay-1", "record:pay-1"]);
    expect(paymentRefunds.entries[0]).toMatchObject({ stripeRefundId: "re_9" });
  });

  it("records the buyer's refund when the payment has no seller and no payout line is written", async () => {
    const paymentRefunds = new InMemoryPaymentRefunds();
    const addLine = vi.fn();
    const svc = new PaymentRefundReconcileService(
      transactionRunnerFromDb({
        transaction: vi.fn(async (fn: (tx: Database) => Promise<void>) => fn({} as Database)),
      } as unknown as Database),
      {
        applyRefundedInTransaction: vi.fn().mockResolvedValue(true),
        findByIdInTransaction: vi
          .fn()
          .mockResolvedValue({ id: "pay-1", amount: "100.00", status: "captured" }),
      } as unknown as IPaymentWriteRepository,
      { addPaymentLineToOpenPayoutOrCreateClawback: addLine },
      mockDomainEventSink(vi.fn()),
      {
        listPending: vi.fn().mockResolvedValue([
          {
            paymentId: "pay-1",
            stripeRefundId: null,
            adminUserId: "admin-1",
            attempts: 0,
            payload: { sellerLegalEntityId: null, amount: "100.00", via: "admin_manual" },
          },
        ]),
        markReconciled: vi.fn(),
        markFailed: vi.fn(),
      } as unknown as IPaymentRefundReconcileRepository,
      paymentRefunds,
    );
    await svc.replayPending(5);
    expect(addLine).not.toHaveBeenCalled();
    expect(paymentRefunds.entries.map((e) => [e.idempotencyKey, e.amountPence])).toEqual([
      ["admin_refund_reconcile:pay-1", 10_000],
    ]);
  });

  it("does not mark reconciled when the payment is not in a state a refund applies to", async () => {
    const payments = {
      applyRefundedInTransaction: vi.fn().mockResolvedValue(false),
      findByIdInTransaction: vi
        .fn()
        .mockResolvedValue({ id: "pay-1", amount: "100.00", status: "pending" }),
    } as unknown as IPaymentWriteRepository;
    const repo = {
      listPending: vi.fn().mockResolvedValue([
        {
          paymentId: "pay-1",
          stripeRefundId: "re_1",
          adminUserId: "admin-1",
          attempts: 0,
          payload: {
            sellerLegalEntityId: "le-1",
            amount: "100.00",
            via: "admin_manual",
          },
        },
      ]),
      markReconciled: vi.fn(),
      markFailed: vi.fn(),
    } as unknown as IPaymentRefundReconcileRepository;
    const db = {
      transaction: vi.fn(async (fn: (tx: Database) => Promise<void>) => fn({} as Database)),
    } as unknown as Database;
    const paymentRefunds = new InMemoryPaymentRefunds();
    const svc = new PaymentRefundReconcileService(
      transactionRunnerFromDb(db),
      payments,
      null,
      mockDomainEventSink(vi.fn()),
      repo,
      paymentRefunds,
    );

    const result = await svc.replayPending(5);
    expect(result).toEqual({ attempted: 1, reconciled: 0 });
    expect(repo.markReconciled).not.toHaveBeenCalled();
    expect(paymentRefunds.entries).toEqual([]);
  });

  describe("a queued refund the record no longer takes", () => {
    const row = {
      paymentId: "pay-1",
      stripeRefundId: "re_1",
      adminUserId: "admin-1",
      attempts: 3,
      payload: { sellerLegalEntityId: "le-1", amount: "100.00", via: "admin_manual" },
    };
    const setup = (status: string, earlier?: { amountPence: number; source?: string }) => {
      const paymentRefunds = new InMemoryPaymentRefunds();
      if (earlier) {
        paymentRefunds.entries.push({
          paymentId: "pay-1",
          idempotencyKey: "evt_card",
          amountPence: earlier.amountPence,
          currency: "GBP",
          source: "card_webhook",
        });
      }
      const repo = {
        listPending: vi.fn().mockResolvedValue([row]),
        markReconciled: vi.fn(),
        markFailed: vi.fn(),
      };
      const addLine = vi.fn();
      const svc = new PaymentRefundReconcileService(
        transactionRunnerFromDb({
          transaction: vi.fn(async (fn: (tx: Database) => Promise<void>) => fn({} as Database)),
        } as unknown as Database),
        {
          applyRefundedInTransaction: vi.fn().mockResolvedValue(true),
          findByIdInTransaction: vi
            .fn()
            .mockResolvedValue({ id: "pay-1", amount: "100.00", status }),
        } as unknown as IPaymentWriteRepository,
        { addPaymentLineToOpenPayoutOrCreateClawback: addLine },
        mockDomainEventSink(vi.fn()),
        repo as unknown as IPaymentRefundReconcileRepository,
        paymentRefunds,
      );
      return { svc, repo, paymentRefunds, addLine };
    };

    it("is done, without a second payout line, when a card refund event recorded it first", async () => {
      const { svc, repo, paymentRefunds, addLine } = setup("refunded", { amountPence: 10_000 });

      expect(await svc.replayPending(5)).toEqual({ attempted: 1, reconciled: 1 });

      expect(repo.markReconciled).toHaveBeenCalledWith("pay-1");
      expect(addLine).not.toHaveBeenCalled();
      expect(paymentRefunds.entries).toHaveLength(1);
    });

    it("stops retrying, and keeps the reason, when it would take refunds above what was captured", async () => {
      const { svc, repo, paymentRefunds, addLine } = setup("captured", { amountPence: 9_000 });

      expect(await svc.replayPending(5)).toEqual({ attempted: 1, reconciled: 0 });

      expect(repo.markReconciled).not.toHaveBeenCalled();
      expect(repo.markFailed).toHaveBeenCalledWith(
        "pay-1",
        "refund_not_recordable:exceeds_payment",
        PAYMENT_REFUND_RECONCILE_MAX_ATTEMPTS,
      );
      expect(addLine).not.toHaveBeenCalled();
      expect(paymentRefunds.entries).toHaveLength(1);
    });
  });

  it("flags a refund that cannot be recorded as already stopped, with its reason", async () => {
    const repo = {
      enqueue: vi.fn(),
      markFailed: vi.fn(),
    } as unknown as IPaymentRefundReconcileRepository;
    const svc = new PaymentRefundReconcileService(
      transactionRunnerFromDb({} as unknown as Database),
      {} as unknown as IPaymentWriteRepository,
      null,
      mockDomainEventSink(vi.fn()),
      repo,
      new InMemoryPaymentRefunds(),
    );
    const payload = {
      sellerLegalEntityId: "le-1",
      amount: "20.00",
      stripeRefundId: "re_1",
      via: "admin_manual" as const,
    };

    await svc.flagNotRecordable({
      paymentId: "pay-1",
      stripeRefundId: "re_1",
      adminUserId: "admin-1",
      payload,
      kind: "other_currency",
    });

    expect(repo.enqueue).toHaveBeenCalledWith({
      paymentId: "pay-1",
      stripeRefundId: "re_1",
      adminUserId: "admin-1",
      payload,
    });
    expect(repo.markFailed).toHaveBeenCalledWith(
      "pay-1",
      "refund_not_recordable:other_currency",
      PAYMENT_REFUND_RECONCILE_MAX_ATTEMPTS,
    );
  });
});
