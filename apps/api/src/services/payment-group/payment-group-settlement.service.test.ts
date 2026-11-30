import type { PaymentCaptureBlock } from "@auction/finance-runtime";
import type {
  PaymentGroupDelivery,
  PaymentGroupMember,
  PaymentGroupRecord,
} from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { mockDomainEventSink } from "../../test/domain-event-sink-mock.js";
import {
  type PaymentGroupSettlementDeps,
  PaymentGroupSettlementService,
} from "./payment-group-settlement.service.js";

const TX = {} as never;

const group = (over: Partial<PaymentGroupRecord> = {}): PaymentGroupRecord => ({
  id: "grp_1",
  buyerLegalEntityId: "org_1",
  createdByUserId: "user_1",
  status: "processing",
  currency: "GBP",
  totalAmount: "200.00",
  checkoutRail: "gb_bank_transfer",
  stripeCheckoutSessionId: "cs_1",
  stripePaymentIntentId: "pi_1",
  stripeChargeId: null,
  amountReceived: "0.00",
  receivedEventAt: null,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  settledAt: null,
  ...over,
});

const members = (): PaymentGroupMember[] =>
  ["pay_a", "pay_b"].map((paymentId) => ({
    paymentId,
    lotId: `lot_${paymentId}`,
    lotTitle: "Work",
    lotNumber: null,
    sellerLegalEntityId: "seller_1",
    buyerId: paymentId === "pay_b" ? "winner_b" : "user_1",
    amount: "100.00",
    status: "authorized",
  }));

const money = {
  eventId: "evt_1",
  groupId: "grp_1",
  paymentIntentId: "pi_1",
  chargeId: "ch_1",
  amountPence: 20_000,
  currency: "gbp",
};

function setup(
  check: () => Promise<PaymentCaptureBlock | { kind: "payable" }>,
  record = group(),
  deliveries: PaymentGroupDelivery[] = [],
) {
  const publish = vi.fn().mockResolvedValue(undefined);
  const captureInTransaction = vi.fn().mockResolvedValue({
    captured: true,
    afterCommit: async () => {},
  });
  const record$ = vi.fn().mockResolvedValue(undefined);
  const deps: PaymentGroupSettlementDeps = {
    transactionRunner: { runInTransaction: async (fn: (tx: never) => unknown) => fn(TX) } as never,
    groups: {
      findById: vi.fn().mockResolvedValue(record),
      listMembers: vi.fn().mockResolvedValue(members()),
      lockInTransaction: vi
        .fn()
        .mockResolvedValue({ group: record, members: members(), deliveries }),
      transitionInTransaction: vi.fn().mockResolvedValue(true),
    } as never,
    payments: { applyAuthorizedInTransaction: vi.fn() },
    capture: { captureInTransaction } as never,
    events: mockDomainEventSink(publish),
    claims: { claim: vi.fn().mockResolvedValue(true) },
    receipt: { send: vi.fn().mockResolvedValue(undefined) },
    unappliedMoney: { record: record$ },
    eligibility: {
      captureBlock: vi.fn(async (_input: unknown) => {
        const result = await check();
        return result.kind === "payable" ? null : result;
      }),
    },
  };
  return {
    service: new PaymentGroupSettlementService(deps),
    deps,
    captureInTransaction,
    record$,
    publish,
  };
}

describe("PaymentGroupSettlementService.settle for accounts that cannot pay", () => {
  it.each([
    [
      "an unverified identity",
      { kind: "held", reason: "identity_verification_required" },
      "account_identity_verification_required",
    ],
    [
      "an organisation under review",
      { kind: "held", reason: "organisation_under_review" },
      "account_organisation_under_review",
    ],
    [
      "a payer put on an AML hold after checkout opened",
      { kind: "held", reason: "aml_hold" },
      "account_aml_hold",
    ],
    [
      "a closed organisation",
      { kind: "refused", reason: "organisation_closed" },
      "account_organisation_closed",
    ],
  ] as const)("captures nothing and opens a finance task for %s", async (_name, result, reason) => {
    const { service, captureInTransaction, record$, deps } = setup(async () => result);

    await expect(service.settle(money)).resolves.toEqual({
      processed: true,
      action: "skipped",
      reason,
    });

    expect(captureInTransaction).not.toHaveBeenCalled();
    expect(deps.groups.transitionInTransaction).not.toHaveBeenCalled();
    expect(record$).toHaveBeenCalledWith(
      TX,
      expect.objectContaining({
        reason: "group_not_settleable",
        paymentGroupId: "grp_1",
        amountCents: 20_000,
      }),
      "org_1",
    );
  });

  it("still answers success, sends the receipt and reports when a capture's follow-up fails", async () => {
    const { service, captureInTransaction, deps } = setup(async () => ({ kind: "payable" }));
    captureInTransaction.mockResolvedValue({
      captured: true,
      afterCommit: async () => {
        throw new Error("fulfilment failed");
      },
    });
    const report = vi.fn();
    deps.errorReporter = { report };

    await expect(service.settle(money)).resolves.toEqual({
      processed: true,
      action: "payment_intent_succeeded",
    });

    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({ code: "payment_after_capture_failed", severity: "error" }),
    );
    expect(deps.receipt.send).toHaveBeenCalled();
  });

  it("treats a group with no recorded payer as not payable", async () => {
    const { service, captureInTransaction, record$ } = setup(
      async () => ({ kind: "payable" }),
      group({ createdByUserId: null }),
    );

    await expect(service.settle(money)).resolves.toMatchObject({
      action: "skipped",
      reason: "account_payer_unknown",
    });
    expect(captureInTransaction).not.toHaveBeenCalled();
    expect(record$).toHaveBeenCalledTimes(1);
  });

  it("captures nothing when the payer is clear but one lot's winner is on an AML hold", async () => {
    const { service, captureInTransaction, record$, deps } = setup(async () => ({
      kind: "payable",
    }));
    // The gate sees the winners the group passes; only "winner_b" is on hold.
    (deps.eligibility.captureBlock as ReturnType<typeof vi.fn>).mockImplementation(
      async (input: { alsoUserIds?: string[] }) =>
        input.alsoUserIds?.includes("winner_b") ? { kind: "held", reason: "aml_hold" } : null,
    );

    await expect(service.settle(money)).resolves.toEqual({
      processed: true,
      action: "skipped",
      reason: "account_aml_hold",
    });

    expect(deps.eligibility.captureBlock).toHaveBeenCalledWith(
      expect.objectContaining({ payerUserId: "user_1", alsoUserIds: ["user_1", "winner_b"] }),
    );
    expect(captureInTransaction).not.toHaveBeenCalled();
    expect(record$).toHaveBeenCalledTimes(1);
  });

  it("settles every invoice when the account can pay", async () => {
    const { service, captureInTransaction, record$, deps } = setup(async () => ({
      kind: "payable",
    }));

    await expect(service.settle(money)).resolves.toMatchObject({
      action: "payment_intent_succeeded",
    });

    expect(deps.eligibility.captureBlock).toHaveBeenCalledWith({
      payerUserId: "user_1",
      buyerLegalEntityId: "org_1",
      alsoUserIds: ["user_1", "winner_b"],
    });
    expect(captureInTransaction).toHaveBeenCalledTimes(2);
    expect(record$).not.toHaveBeenCalled();
  });

  describe("a payment that includes courier delivery", () => {
    const courier: PaymentGroupDelivery = {
      quoteId: "quote_1",
      lotId: "lot_pay_a",
      amount: "180.00",
    };
    const withDelivery = group({ totalAmount: "380.00" });

    it("settles every invoice when the money is the invoices and the delivery", async () => {
      const { service, captureInTransaction, record$, deps } = setup(
        async () => ({ kind: "payable" }),
        withDelivery,
        [courier],
      );
      await expect(service.settle({ ...money, amountPence: 38_000 })).resolves.toMatchObject({
        action: "payment_intent_succeeded",
      });
      expect(captureInTransaction).toHaveBeenCalledTimes(2);
      expect(record$).not.toHaveBeenCalled();
      // The receipt lists the delivery as well as the invoices.
      expect(deps.receipt.send).toHaveBeenCalledWith(
        withDelivery,
        expect.arrayContaining([expect.objectContaining({ paymentId: "pay_a" })]),
        [courier],
      );
    });

    it("tells the books in the same transaction, by reference only, which rows were settled", async () => {
      const { service, publish } = setup(async () => ({ kind: "payable" }), withDelivery, [
        courier,
      ]);
      await service.settle({ ...money, amountPence: 38_000 });
      const settled = publish.mock.calls
        .map(([event]) => event)
        .filter((event) => event.eventType === "payment_group.settled");
      expect(settled).toHaveLength(1);
      expect(settled[0]).toMatchObject({
        aggregateType: "payment_group",
        aggregateId: "grp_1",
        actingLegalEntityId: "org_1",
      });
      expect(Object.keys(settled[0].payload).sort()).toEqual([
        "buyerLegalEntityId",
        "deliveryQuoteIds",
        "paymentGroupId",
        "paymentIds",
        "settledAt",
      ]);
      expect(settled[0].payload).toMatchObject({
        paymentGroupId: "grp_1",
        buyerLegalEntityId: "org_1",
        paymentIds: ["pay_a", "pay_b"],
        deliveryQuoteIds: ["quote_1"],
      });
    });

    it("captures nothing and alerts finance when only the invoices' money arrived", async () => {
      const { service, captureInTransaction, record$, publish } = setup(
        async () => ({ kind: "payable" }),
        withDelivery,
        [courier],
      );
      await expect(service.settle(money)).resolves.toMatchObject({
        action: "skipped",
        reason: "amount_mismatch",
      });
      expect(captureInTransaction).not.toHaveBeenCalled();
      expect(record$).toHaveBeenCalledTimes(1);
      expect(publish.mock.calls.map(([event]) => event.eventType)).not.toContain(
        "payment_group.settled",
      );
    });
  });

  it("rejects when the eligibility read fails, so the provider retries", async () => {
    const { service, captureInTransaction } = setup(async () => {
      throw new Error("db_unavailable");
    });

    await expect(service.settle(money)).rejects.toThrow("db_unavailable");
    expect(captureInTransaction).not.toHaveBeenCalled();
  });
});
