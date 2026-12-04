import { parsePaymentTierLimits } from "@auction/domain";
import { PaymentTierPolicy } from "@auction/finance-runtime";
import type { PaymentRecord } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { releaseManualReviewForCapture } from "./payment-admin-ops.js";
import { recordBankTransferReceived } from "./payment-bank-transfer-ops.js";
import type { PaymentServiceDeps } from "./payment-service-types.js";

const tierPolicy = new PaymentTierPolicy(
  parsePaymentTierLimits({
    STRIPE_CARD_CHECKOUT_MAX: 10_000,
    STRIPE_MANUAL_REVIEW_MIN: 500_000,
    STRIPE_ABSOLUTE_MAX: 999_999.99,
  }),
);

const finance = { userId: "staff-1", role: "staff", staffRoles: ["administrator" as const] };
const input = { reference: "FPS 20261204 0042", receivedOn: "2026-12-04" };
const today = new Date("2026-12-05T10:00:00.000Z");

function held(overrides: Partial<PaymentRecord> = {}): PaymentRecord {
  return {
    id: "pay-1",
    lotId: "lot-1",
    buyerId: "buyer-1",
    paidByUserId: "buyer-1",
    amount: "1250000.00",
    status: "requires_manual_review",
    sellerLegalEntityId: "seller-1",
    ...overrides,
  } as PaymentRecord;
}

function world(payment: PaymentRecord = held(), lotEndTime?: Date) {
  const events: string[] = [];
  const afterCommit = vi.fn(async () => {});
  const capture = vi.fn(async () => {
    events.push("capture");
    return { captured: true, afterCommit };
  });
  const publish = vi.fn(async () => {
    events.push("publish");
  });
  const ensureInvoiceForPayment = vi.fn(async () => {
    events.push("accounting_invoice");
    return { ok: true };
  });
  const updateStatus = vi.fn();
  const deps = {
    payments: { findById: vi.fn(async () => payment), updateStatus },
    lots: {
      findById: vi.fn(async () => ({
        id: "lot-1",
        buyerLegalEntityId: "le-1",
        ...(lotEndTime ? { endTime: lotEndTime } : {}),
      })),
    },
    users: { findById: vi.fn(async () => ({ id: "buyer-1", email: "b@example.com", name: "B" })) },
    accounting: { isConfigured: () => true, ensureInvoiceForPayment },
    paymentTierPolicy: tierPolicy,
    paymentCapture: { capture },
    transactionRunner: { runInTransaction: async (fn: (tx: unknown) => unknown) => fn({}) },
    domainEventSink: { withTx: () => ({ publish }) },
    settlementCompliance: null,
    paymentEligibility: { captureBlock: vi.fn(async () => null) },
    xeroInvoiceBlocking: false,
    checkoutOrchestratorDeps: {},
  } as unknown as PaymentServiceDeps;
  return { deps, events, capture, publish, afterCommit, ensureInvoiceForPayment, updateStatus };
}

describe("recordBankTransferReceived", () => {
  it("marks a held invoice above the online limit paid, with the accounting invoice first and an audit event", async () => {
    const w = world();

    const result = await recordBankTransferReceived(w.deps, finance, "pay-1", input, today);

    expect(result.isOk()).toBe(true);
    expect(w.events).toEqual(["accounting_invoice", "capture", "publish"]);
    expect(w.capture).toHaveBeenCalledWith(
      expect.objectContaining({ paymentId: "pay-1", via: "admin_manual" }),
    );
    expect(w.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "payment.bank_transfer_recorded",
        actorUserId: "staff-1",
        payload: expect.objectContaining({
          paymentId: "pay-1",
          amountCents: 125_000_000,
          reference: input.reference,
          receivedOn: input.receivedOn,
        }),
      }),
    );
    expect(w.afterCommit).toHaveBeenCalledTimes(1);
  });

  it("is refused for a total that can be paid online", async () => {
    const w = world(held({ amount: "600000.00" }));

    const result = await recordBankTransferReceived(w.deps, finance, "pay-1", input, today);

    expect(result.isErr()).toBe(true);
    expect(result._unsafeUnwrapErr()).toMatchObject({
      status: 409,
      code: "payment_within_online_limit",
    });
    expect(w.capture).not.toHaveBeenCalled();
  });

  it("takes a total exactly at the online limit as payable online", async () => {
    const w = world(held({ amount: "999999.99" }));
    const result = await recordBankTransferReceived(w.deps, finance, "pay-1", input, today);
    expect(result.isErr()).toBe(true);
  });

  it("only records for a held invoice, never a paid or pending one", async () => {
    for (const status of ["pending", "captured"] as const) {
      const w = world(held({ status }));
      const result = await recordBankTransferReceived(w.deps, finance, "pay-1", input, today);
      expect(result._unsafeUnwrapErr()).toMatchObject({ status: 409 });
      expect(w.capture).not.toHaveBeenCalled();
    }
  });

  it("refuses a transfer dated in the future and a role without finance access", async () => {
    const w = world();
    const future = await recordBankTransferReceived(
      w.deps,
      finance,
      "pay-1",
      { ...input, receivedOn: "2026-12-06" },
      today,
    );
    expect(future._unsafeUnwrapErr()).toMatchObject({ status: 400 });
    const client = await recordBankTransferReceived(
      w.deps,
      { userId: "u", role: "client", staffRoles: undefined },
      "pay-1",
      input,
      today,
    );
    expect(client._unsafeUnwrapErr()).toMatchObject({ status: 403 });
    expect(w.capture).not.toHaveBeenCalled();
  });

  it("records a second request that applied nothing as already recorded, with no second audit event", async () => {
    const w = world();
    const first = await recordBankTransferReceived(w.deps, finance, "pay-1", input, today);
    expect(first.isOk()).toBe(true);
    w.capture.mockResolvedValueOnce({ captured: false, afterCommit: undefined } as never);

    const second = await recordBankTransferReceived(
      w.deps,
      finance,
      "pay-1",
      { reference: "FPS OTHER 99", receivedOn: "2026-12-03" },
      today,
    );

    expect(second._unsafeUnwrapErr()).toMatchObject({ status: 409 });
    expect(second._unsafeUnwrapErr().message).toMatch(/already been recorded/);
    expect(w.publish).toHaveBeenCalledTimes(1);
  });

  it("refuses a day that is not on the calendar", async () => {
    const w = world();
    const result = await recordBankTransferReceived(
      w.deps,
      finance,
      "pay-1",
      { ...input, receivedOn: "2026-02-31" },
      today,
    );
    expect(result._unsafeUnwrapErr()).toMatchObject({ status: 400 });
    expect(w.capture).not.toHaveBeenCalled();
  });

  it("refuses a day before the lot ended", async () => {
    const w = world(held(), new Date("2026-12-04T18:00:00.000Z"));
    const result = await recordBankTransferReceived(
      w.deps,
      finance,
      "pay-1",
      { ...input, receivedOn: "2026-12-03" },
      today,
    );
    expect(result._unsafeUnwrapErr()).toMatchObject({ status: 400 });
    expect(result._unsafeUnwrapErr().message).toMatch(/before the lot ended/);
  });

  it("compares with the London day, so the hour after midnight in summer is already today", async () => {
    const w = world();
    // 23:30 UTC on 1 July is 00:30 on 2 July in London.
    const result = await recordBankTransferReceived(
      w.deps,
      finance,
      "pay-1",
      { ...input, receivedOn: "2026-07-02" },
      new Date("2026-07-01T23:30:00.000Z"),
    );
    expect(result.isOk()).toBe(true);
  });

  it("does not capture when the accounting invoice is required and unavailable", async () => {
    const w = world();
    (w.deps as { xeroInvoiceBlocking: boolean }).xeroInvoiceBlocking = true;
    w.ensureInvoiceForPayment.mockResolvedValueOnce({ ok: false });

    const result = await recordBankTransferReceived(w.deps, finance, "pay-1", input, today);

    expect(result._unsafeUnwrapErr()).toMatchObject({ status: 503 });
    expect(w.capture).not.toHaveBeenCalled();
  });
});

describe("releasing a held invoice above the online limit", () => {
  it("is refused with a pointer to recording the transfer, and nothing moves", async () => {
    const w = world();

    const result = await releaseManualReviewForCapture(w.deps, "staff-1", "staff", "pay-1", [
      "administrator",
    ]);

    expect(result.isErr()).toBe(true);
    expect(result._unsafeUnwrapErr()).toMatchObject({
      status: 409,
      code: "payment_over_online_limit_record_transfer",
    });
    expect(result._unsafeUnwrapErr().message).toMatch(/Record the bank transfer/);
    expect(w.updateStatus).not.toHaveBeenCalled();
  });
});
