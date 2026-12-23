import { describe, expect, it, vi } from "vitest";
import type { IServerConversions } from "../interfaces/server-conversions.js";
import {
  InMemoryDealPayments,
  fakeScope,
  inlineTransactions,
  makeDeal,
  makePayment,
  recordingSink,
} from "./deal-fixtures.test-util.js";
import { DealPaymentSettlementService } from "./deal-payment-settlement.service.js";
import type { DealTransitionOutcome } from "./deal-transition.service.js";

function setup(
  opts: {
    status?: "open" | "processing" | "paid" | "cancelled" | "refunded";
    transition?: DealTransitionOutcome;
    payment?: Partial<ReturnType<typeof makePayment>>;
    payoutLine?: boolean;
    serverConversions?: IServerConversions;
  } = {},
) {
  const payments = new InMemoryDealPayments([
    makePayment({ status: opts.status ?? "open", ...opts.payment }),
  ]);
  const unapplied = vi.fn(
    async (_tx: unknown, _money: Record<string, unknown>, _le?: unknown) => {},
  );
  const events = recordingSink();
  const deal = makeDeal();
  const seen = new Set<string>();
  const transition = vi.fn(
    async (): Promise<DealTransitionOutcome> => opts.transition ?? { kind: "ok", deal },
  );
  const service = new DealPaymentSettlementService({
    unappliedMoney: { record: unapplied },
    payouts: { hasPayoutLine: async () => opts.payoutLine ?? false },
    transactionRunner: inlineTransactions,
    scopeForTx: () => fakeScope(deal, payments, events),
    transitions: { transition },
    claims: {
      claim: async (_tx, id) => {
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      },
    },
    serverConversions: opts.serverConversions ?? null,
    now: () => new Date("2026-11-04T09:00:00Z"),
  });
  return { service, payments, events, transition, unapplied };
}

const paid = {
  eventId: "evt_1",
  paymentId: "pay-1",
  paymentIntentId: "pi_1",
  chargeId: "ch_1",
  amountMinor: 4_800_000,
};

describe("DealPaymentSettlementService.settle", () => {
  it("marks the payment paid, moves the deal to paid and publishes the payment", async () => {
    const { service, payments, events, transition } = setup();
    const result = await service.settle(paid);
    expect(result).toEqual({ processed: true, action: "payment_intent_succeeded" });
    expect(payments.rows[0]).toMatchObject({ status: "paid", stripeChargeId: "ch_1" });
    expect(transition).toHaveBeenCalledWith(
      "deal-1",
      "mark_paid",
      { actorUserId: null },
      expect.anything(),
    );
    expect(events.events).toEqual([
      {
        eventType: "private_sale_deal.payment_paid",
        payload: {
          dealId: "deal-1",
          reference: "PS-0001",
          paymentId: "pay-1",
          amountMinor: 4_800_000,
        },
      },
    ]);
  });

  it("is idempotent: a redelivered event changes nothing", async () => {
    const { service, transition, events } = setup();
    await service.settle(paid);
    const again = await service.settle(paid);
    expect(again).toMatchObject({ processed: false, reason: "duplicate_event" });
    expect(transition).toHaveBeenCalledTimes(1);
    expect(events.events).toHaveLength(1);
  });

  it("does not pay twice, or raise anything, when the same money is reported again", async () => {
    const { service, transition, unapplied } = setup({
      status: "paid",
      payment: { stripePaymentIntentId: "pi_1", stripeChargeId: "ch_1" },
    });
    const result = await service.settle({ ...paid, eventId: "evt_2" });
    expect(result).toMatchObject({ reason: "payment_not_open" });
    expect(transition).not.toHaveBeenCalled();
    expect(unapplied).not.toHaveBeenCalled();
  });

  it("opens a finance task, never a silent skip, for money that arrives after a recorded transfer", async () => {
    // The race: the deal was paid by a transfer finance recorded, then the buyer's card was taken.
    const { service, payments, transition, unapplied } = setup({
      status: "paid",
      payment: { rail: "gb_bank_transfer", recordedByUserId: "u-finance", bankReference: "FP 1" },
    });
    const result = await service.settle({ ...paid, eventId: "evt_late" });
    expect(result).toEqual({
      processed: true,
      action: "unapplied_money_recorded",
      reason: "private_sale_payment_not_applied",
    });
    expect(transition).not.toHaveBeenCalled();
    expect(payments.rows[0]).toMatchObject({ status: "paid", bankReference: "FP 1" });
    expect(unapplied).toHaveBeenCalledTimes(1);
    expect(unapplied.mock.calls[0]?.[1]).toMatchObject({
      reason: "private_sale_payment_not_applied",
      stripePaymentIntentId: "pi_1",
      stripeChargeId: "ch_1",
      stripeEventId: "evt_late",
      privateSaleDealId: "deal-1",
      privateSaleDealPaymentId: "pay-1",
      amountCents: 4_800_000,
      currency: "GBP",
    });
    expect(unapplied.mock.calls[0]?.[2]).toBe("le-buyer");
  });

  it("opens a finance task for money that arrives on a payment whose checkout was ended", async () => {
    const { service, payments, unapplied } = setup({ status: "cancelled" });
    const result = await service.settle(paid);
    expect(result).toMatchObject({ processed: true, action: "unapplied_money_recorded" });
    expect(payments.rows[0]?.status).toBe("cancelled");
    expect(unapplied.mock.calls[0]?.[1]).toMatchObject({
      reason: "private_sale_payment_not_applied",
    });
  });

  it("sends no receipt for money that was not applied", async () => {
    const receipt = { send: vi.fn(async () => undefined) };
    const payments = new InMemoryDealPayments([makePayment({ status: "cancelled" })]);
    const service = new DealPaymentSettlementService({
      unappliedMoney: { record: vi.fn(async () => undefined) },
      payouts: { hasPayoutLine: async () => false },
      transactionRunner: inlineTransactions,
      scopeForTx: () => fakeScope(makeDeal(), payments, recordingSink()),
      transitions: { transition: vi.fn() },
      claims: { claim: async () => true },
      receipt,
    });
    await service.settle(paid);
    expect(receipt.send).not.toHaveBeenCalled();
  });

  it("opens a finance task for an amount that differs from what the checkout charged", async () => {
    const { service, payments, unapplied } = setup();
    const result = await service.settle({ ...paid, amountMinor: 100 });
    expect(result).toEqual({
      processed: true,
      action: "unapplied_money_recorded",
      reason: "amount_mismatch",
    });
    expect(payments.rows[0]?.status).toBe("open");
    expect(unapplied.mock.calls[0]?.[1]).toMatchObject({
      reason: "amount_mismatch",
      amountCents: 100,
      privateSaleDealPaymentId: "pay-1",
    });
  });

  it("keeps the money recorded when the deal was no longer waiting for it", async () => {
    const { service, payments } = setup({ transition: { kind: "blocked", blockers: [] } });
    const result = await service.settle(paid);
    expect(result).toMatchObject({ processed: true, reason: "deal_not_invoiced" });
    expect(payments.rows[0]?.status).toBe("paid");
  });

  it("skips a payment it does not know", async () => {
    const { service } = setup();
    expect(await service.settle({ ...paid, paymentId: "nope" })).toMatchObject({
      reason: "private_sale_payment_not_found",
    });
  });
});

describe("DealPaymentSettlementService other events", () => {
  it("marks a bank transfer as processing once", async () => {
    const { service, payments } = setup();
    expect(await service.markProcessing({ eventId: "e1", paymentId: "pay-1" })).toMatchObject({
      action: "payment_intent_processing",
    });
    expect(payments.rows[0]?.status).toBe("processing");
    expect(await service.markProcessing({ eventId: "e1", paymentId: "pay-1" })).toMatchObject({
      reason: "duplicate_event",
    });
  });

  it("cancels an open checkout and publishes why", async () => {
    const { service, payments, events } = setup();
    await service.cancel({ eventId: "e2", paymentId: "pay-1", reason: "checkout_expired" });
    expect(payments.rows[0]?.status).toBe("cancelled");
    expect(events.events[0]).toMatchObject({
      eventType: "private_sale_deal.payment_cancelled",
      payload: { reason: "checkout_expired" },
    });
  });

  it("never cancels a payment that is already paid", async () => {
    const { service, payments } = setup({ status: "paid" });
    const result = await service.cancel({
      eventId: "e3",
      paymentId: "pay-1",
      reason: "checkout_expired",
    });
    expect(result).toMatchObject({ reason: "payment_not_open" });
    expect(payments.rows[0]?.status).toBe("paid");
  });

  it("records a full refund made at the provider, and a partial one as the amount returned so far", async () => {
    const { service, payments, events } = setup({ status: "paid" });
    payments.rows = payments.rows.map((r) => ({
      ...r,
      stripeChargeId: "ch_1",
      paidAt: new Date(),
    }));

    const partial = await service.refunded({
      eventId: "r1",
      chargeId: "ch_1",
      refundedMinor: 1_000,
      refundId: "re_1",
    });
    expect(partial).toMatchObject({ reason: "partial_refund" });
    expect(payments.rows[0]).toMatchObject({ status: "paid", refundedMinor: 1_000 });
    expect(events.events.at(-1)).toMatchObject({
      eventType: "private_sale_deal.payment_partly_refunded",
      payload: { refundedMinor: 1_000 },
    });

    // The provider reports the running total, so a larger one moves it up and a repeat is ignored.
    await service.refunded({
      eventId: "r1b",
      chargeId: "ch_1",
      refundedMinor: 2_500,
      refundId: null,
    });
    expect(payments.rows[0]?.refundedMinor).toBe(2_500);
    const repeat = await service.refunded({
      eventId: "r1c",
      chargeId: "ch_1",
      refundedMinor: 2_500,
      refundId: null,
    });
    expect(repeat).toMatchObject({ action: "skipped" });
    expect(payments.rows[0]?.refundedMinor).toBe(2_500);

    const full = await service.refunded({
      eventId: "r2",
      chargeId: "ch_1",
      refundedMinor: 4_800_000,
      refundId: "re_2",
    });
    expect(full).toEqual({ processed: true, action: "refund_received" });
    expect(payments.rows[0]).toMatchObject({ status: "refunded", refundedMinor: 4_800_000 });
    expect(events.events.at(-1)?.eventType).toBe("private_sale_deal.payment_refunded");
  });
});

describe("DealPaymentSettlementService receipt", () => {
  it("sends the buyer's receipt once the payment is recorded, and not for a repeat", async () => {
    const receipt = { send: vi.fn(async () => undefined) };
    const { payments, events, transition } = setup();
    const deal = makeDeal();
    const service = new DealPaymentSettlementService({
      unappliedMoney: { record: vi.fn(async () => undefined) },
      payouts: { hasPayoutLine: async () => false },
      transactionRunner: inlineTransactions,
      scopeForTx: () => fakeScope(deal, payments, events),
      transitions: { transition },
      claims: { claim: async (_tx, id) => id !== "dup" },
      receipt,
    });
    await service.settle(paid);
    expect(receipt.send).toHaveBeenCalledWith({ paymentId: "pay-1" });
    await service.settle({ ...paid, eventId: "dup" });
    expect(receipt.send).toHaveBeenCalledTimes(1);
  });

  it("keeps the payment recorded when the receipt cannot be sent", async () => {
    const receipt = {
      send: vi.fn(async () => {
        throw new Error("mail down");
      }),
    };
    const { payments, events, transition } = setup();
    const deal = makeDeal();
    const service = new DealPaymentSettlementService({
      unappliedMoney: { record: vi.fn(async () => undefined) },
      payouts: { hasPayoutLine: async () => false },
      transactionRunner: inlineTransactions,
      scopeForTx: () => fakeScope(deal, payments, events),
      transitions: { transition },
      claims: { claim: async () => true },
      receipt,
    });
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await service.settle(paid)).toEqual({
      processed: true,
      action: "payment_intent_succeeded",
    });
    quiet.mockRestore();
    expect(payments.rows[0]?.status).toBe("paid");
  });
});

describe("DealPaymentSettlementService.recordTransferReceived", () => {
  const invoiced = makeDeal({ stage: "invoiced", priceMinor: 4_800_000 });
  const transfer = {
    dealId: "deal-1",
    recordedByUserId: "u-finance",
    bankReference: "FP 4411",
    amountMinor: 4_800_000,
  };

  function transferSetup(
    opts: { rows?: ReturnType<typeof makePayment>[]; transition?: DealTransitionOutcome } = {},
  ) {
    const payments = new InMemoryDealPayments(opts.rows ?? []);
    const events = recordingSink();
    const transition = vi.fn(
      async (): Promise<DealTransitionOutcome> => opts.transition ?? { kind: "ok", deal: invoiced },
    );
    const receipt = { send: vi.fn(async () => undefined) };
    const service = new DealPaymentSettlementService({
      unappliedMoney: { record: vi.fn(async () => undefined) },
      payouts: { hasPayoutLine: async () => false },
      transactionRunner: inlineTransactions,
      scopeForTx: () => fakeScope(invoiced, payments, events),
      transitions: { transition },
      claims: { claim: async () => true },
      receipt,
      now: () => new Date("2026-11-04T09:00:00Z"),
    });
    return { service, payments, events, transition, receipt };
  }

  it("records the transfer as the deal's paid payment, moves the deal to paid and sends the receipt", async () => {
    const { service, payments, events, transition, receipt } = transferSetup();
    const result = await service.recordTransferReceived(transfer);
    expect(result).toMatchObject({ ok: true });
    expect(payments.rows).toHaveLength(1);
    expect(payments.rows[0]).toMatchObject({
      status: "paid",
      rail: "gb_bank_transfer",
      amountMinor: 4_800_000,
      recordedByUserId: "u-finance",
      bankReference: "FP 4411",
      createdByUserId: "u-buyer",
    });
    expect(transition).toHaveBeenCalledWith(
      "deal-1",
      "mark_paid",
      { actorUserId: "u-finance" },
      expect.anything(),
    );
    expect(events.events.map((e) => e.eventType)).toEqual([
      "private_sale_deal.bank_transfer_recorded",
      "private_sale_deal.payment_paid",
    ]);
    expect(receipt.send).toHaveBeenCalledWith({ paymentId: payments.rows[0]?.id });
  });

  it("lets go of the buyer's open checkout when it records the transfer", async () => {
    const { service, payments, events } = transferSetup({
      rows: [makePayment({ status: "open", stripeCheckoutSessionId: "cs_1" })],
    });
    expect(await service.recordTransferReceived(transfer)).toMatchObject({ ok: true });
    expect(payments.rows.map((r) => r.status).sort()).toEqual(["cancelled", "paid"]);
    expect(events.events[0]).toMatchObject({
      eventType: "private_sale_deal.payment_cancelled",
      payload: { reason: "transfer_recorded" },
    });
  });

  it.each([
    ["a different amount", { amountMinor: 4_799_999 }, "amount_mismatch"],
    ["too much", { amountMinor: 4_800_001 }, "amount_mismatch"],
  ])("refuses %s and records nothing", async (_why, change, error) => {
    const { service, payments, transition, receipt } = transferSetup();
    expect(await service.recordTransferReceived({ ...transfer, ...change })).toEqual({
      ok: false,
      error,
    });
    expect(payments.rows).toHaveLength(0);
    expect(transition).not.toHaveBeenCalled();
    expect(receipt.send).not.toHaveBeenCalled();
  });

  it("leaves the buyer's own bank transfer to land instead of recording a second payment", async () => {
    const { service, payments } = transferSetup({ rows: [makePayment({ status: "processing" })] });
    expect(await service.recordTransferReceived(transfer)).toEqual({
      ok: false,
      error: "transfer_in_flight",
    });
    expect(payments.rows).toHaveLength(1);
  });

  it("tells the second of two finance users the deal is paid, without a raw error", async () => {
    // The first record committed between the second's check and its claim: the claim hands back
    // the payment that won, and nothing of the second record is kept.
    const { service, payments, transition, receipt } = transferSetup();
    const claim = payments.claim.bind(payments);
    payments.claim = async (input) => {
      await claim(input);
      return claim(input);
    };
    expect(await service.recordTransferReceived(transfer)).toEqual({
      ok: false,
      error: "already_paid",
    });
    expect(transition).not.toHaveBeenCalled();
    expect(receipt.send).not.toHaveBeenCalled();
  });

  it("maps the database's unique-key refusal to already paid", async () => {
    const { service, payments } = transferSetup();
    payments.claim = async () => {
      throw Object.assign(new Error("insert failed"), {
        cause: { code: "23505", constraint: "private_sale_deal_payment_live_uidx" },
      });
    };
    expect(await service.recordTransferReceived(transfer)).toEqual({
      ok: false,
      error: "already_paid",
    });
  });

  it("lets any other database error through, so it is not mistaken for a paid deal", async () => {
    const { service, payments } = transferSetup();
    payments.claim = async () => {
      throw new Error("connection lost");
    };
    await expect(service.recordTransferReceived(transfer)).rejects.toThrow("connection lost");
  });

  it("tells the second user the deal is paid when the deal moved under the record", async () => {
    const { service, receipt } = transferSetup({ transition: { kind: "conflict" } });
    expect(await service.recordTransferReceived(transfer)).toEqual({
      ok: false,
      error: "already_paid",
    });
    expect(receipt.send).not.toHaveBeenCalled();
  });

  it("will not record a second payment for a deal that is paid", async () => {
    const { service, payments } = transferSetup({ rows: [makePayment({ status: "paid" })] });
    expect(await service.recordTransferReceived(transfer)).toEqual({
      ok: false,
      error: "already_paid",
    });
    expect(payments.rows).toHaveLength(1);
  });

  it("cannot be recorded for a deal that is not waiting for payment", async () => {
    const payments = new InMemoryDealPayments();
    const service = new DealPaymentSettlementService({
      unappliedMoney: { record: vi.fn(async () => undefined) },
      payouts: { hasPayoutLine: async () => false },
      transactionRunner: inlineTransactions,
      scopeForTx: () => fakeScope(makeDeal({ stage: "agreed" }), payments, recordingSink()),
      transitions: { transition: vi.fn() },
      claims: { claim: async () => true },
    });
    expect(await service.recordTransferReceived(transfer)).toEqual({
      ok: false,
      error: "not_invoiced",
    });
    expect(payments.rows).toHaveLength(0);
  });

  it("undoes the record when the deal does not move to paid", async () => {
    const { service, receipt } = transferSetup({ transition: { kind: "blocked", blockers: [] } });
    expect(await service.recordTransferReceived(transfer)).toEqual({
      ok: false,
      error: "not_invoiced",
    });
    expect(receipt.send).not.toHaveBeenCalled();
  });
});

describe("DealPaymentSettlementService part refunds after the payout", () => {
  const refund = { eventId: "r1", chargeId: "ch_1", refundedMinor: 100_000, refundId: "re_1" };
  const chargePaid = { status: "paid" as const, payment: { stripeChargeId: "ch_1" } };

  it("raises a finance task when part of the money goes back after the payout included the deal", async () => {
    const { service, payments, unapplied } = setup({ ...chargePaid, payoutLine: true });
    await service.refunded(refund);
    expect(payments.rows[0]).toMatchObject({ status: "paid", refundedMinor: 100_000 });
    expect(unapplied).toHaveBeenCalledTimes(1);
    expect(unapplied.mock.calls[0]?.[1]).toMatchObject({
      reason: "private_sale_refund_after_payout",
      stripeEventId: "r1",
      privateSaleDealId: "deal-1",
      privateSaleDealPaymentId: "pay-1",
      amountCents: 100_000,
    });
  });

  it("raises one for each part refund, with the amount that went back this time", async () => {
    const { service, unapplied } = setup({ ...chargePaid, payoutLine: true });
    await service.refunded(refund);
    await service.refunded({ ...refund, eventId: "r2", refundedMinor: 250_000 });
    expect(unapplied.mock.calls.map((call) => call[1].amountCents)).toEqual([100_000, 150_000]);
  });

  it("raises one when the rest goes back too, and none when the payout does not include the deal", async () => {
    const withPayout = setup({ ...chargePaid, payoutLine: true });
    await withPayout.service.refunded({ ...refund, refundedMinor: 4_800_000 });
    expect(withPayout.unapplied).toHaveBeenCalledTimes(1);
    const noPayout = setup(chargePaid);
    await noPayout.service.refunded(refund);
    expect(noPayout.unapplied).not.toHaveBeenCalled();
  });

  it("raises nothing for a report that records nothing new", async () => {
    const { service, unapplied } = setup({ ...chargePaid, payoutLine: true });
    await service.refunded(refund);
    await service.refunded({ ...refund, eventId: "r3" });
    expect(unapplied).toHaveBeenCalledTimes(1);
  });
});

describe("DealPaymentSettlementService refunds that fail", () => {
  const paidWithRefund = (refundedMinor: number, status: "paid" | "refunded" = "paid") => ({
    status,
    payment: { stripeChargeId: "ch_1", refundedMinor },
  });
  const failed = {
    eventId: "f1",
    chargeId: "ch_1",
    refundedMinor: 0,
    refundId: null,
    reversibleMinor: 100_000,
  };
  const reasons = (unapplied: { mock: { calls: unknown[][] } }) =>
    unapplied.mock.calls.map((call) => (call[1] as { reason: string }).reason);

  it("takes a part refund Stripe reports failed back, so the seller is settled on the lower total", async () => {
    const { service, payments, events } = setup(paidWithRefund(100_000));
    expect(await service.refunded(failed)).toEqual({ processed: true, action: "refund_reversed" });
    expect(payments.rows[0]).toMatchObject({ status: "paid", refundedMinor: 0 });
    expect(events.events.at(-1)).toEqual({
      eventType: "private_sale_deal.payment_refund_reversed",
      payload: {
        dealId: "deal-1",
        reference: "PS-0001",
        paymentId: "pay-1",
        amountMinor: 4_800_000,
        reversedMinor: 100_000,
        refundedMinor: 0,
      },
    });
  });

  it("tells finance the buyer is still owed the money, even when no payout includes the deal", async () => {
    const { service, unapplied } = setup(paidWithRefund(100_000));
    await service.refunded(failed);
    expect(reasons(unapplied)).toEqual(["private_sale_refund_failed"]);
    expect(unapplied.mock.calls[0]?.[1]).toMatchObject({
      stripeEventId: "refund_failed:f1",
      privateSaleDealId: "deal-1",
      privateSaleDealPaymentId: "pay-1",
      amountCents: 100_000,
    });
  });

  it("raises a task for each failure, even when two take the total to the same figure", async () => {
    const { service, payments, unapplied } = setup(paidWithRefund(100_000));
    await service.refunded(failed);
    // Staff refund again; that refund fails too and the total returns to the same figure.
    const row = payments.rows[0];
    if (!row) throw new Error("payment missing");
    payments.rows[0] = { ...row, refundedMinor: 100_000 };
    await service.refunded({ ...failed, eventId: "f2" });
    expect(unapplied.mock.calls.map((c) => c[1].stripeEventId)).toEqual([
      "refund_failed:f1",
      "refund_failed:f2",
    ]);
    // A replay of the same event raises nothing.
    const replay = await service.refunded({ ...failed, eventId: "f2" });
    expect(replay).toMatchObject({ processed: false, reason: "duplicate_event" });
    expect(unapplied).toHaveBeenCalledTimes(2);
  });

  it("tells finance for a deal already cancelled after it was refunded in full", async () => {
    // The payment goes back to paid on a cancelled deal: LAX holds the buyer's money again.
    const { service, payments, unapplied } = setup(paidWithRefund(4_800_000, "refunded"));
    await service.refunded({ ...failed, reversibleMinor: 4_800_000 });
    expect(payments.rows[0]).toMatchObject({ status: "paid", refundedMinor: 0 });
    expect(reasons(unapplied)).toEqual(["private_sale_refund_failed"]);
    expect(unapplied.mock.calls[0]?.[1]).toMatchObject({ amountCents: 4_800_000 });
  });

  it("tells finance for a released deal not yet paid out, which is settled at the full price again", async () => {
    const { service, payments, unapplied } = setup({
      ...paidWithRefund(4_800_000, "refunded"),
      payoutLine: false,
    });
    await service.refunded({ ...failed, reversibleMinor: 4_800_000 });
    expect(payments.rows[0]).toMatchObject({ status: "paid", refundedMinor: 0 });
    expect(reasons(unapplied)).toEqual(["private_sale_refund_failed"]);
  });

  it("also asks finance to put the seller's payout right when the payout already included the deal", async () => {
    const { service, unapplied } = setup({ ...paidWithRefund(100_000), payoutLine: true });
    await service.refunded(failed);
    expect(reasons(unapplied)).toEqual([
      "private_sale_refund_failed",
      "private_sale_refund_reversed_after_payout",
    ]);
    expect(unapplied.mock.calls[1]?.[1]).toMatchObject({
      stripeEventId: "f1",
      amountCents: 100_000,
    });
  });

  it("takes back only what failed: a refund that went through stays", async () => {
    const { service, payments } = setup(paidWithRefund(250_000));
    await service.refunded({ ...failed, refundedMinor: 150_000 });
    expect(payments.rows[0]).toMatchObject({ refundedMinor: 150_000 });
  });

  it("never takes back more than failed, so money returned another way is left for finance", async () => {
    const { service, payments } = setup(paidWithRefund(250_000));
    await service.refunded({ ...failed, refundedMinor: 0, reversibleMinor: 50_000 });
    expect(payments.rows[0]).toMatchObject({ refundedMinor: 200_000 });
  });

  it("takes a refund back once: a second report of the same failure changes nothing", async () => {
    const { service, payments, events, unapplied } = setup(paidWithRefund(100_000));
    await service.refunded(failed);
    const repeat = await service.refunded({ ...failed, eventId: "f2" });
    expect(repeat).toMatchObject({ action: "skipped" });
    expect(payments.rows[0]?.refundedMinor).toBe(0);
    expect(events.events).toHaveLength(1);
    expect(unapplied).toHaveBeenCalledTimes(1);
  });

  it("does not take a refund back from a list read before the record last changed", async () => {
    // The list was read when the record said 0; by the time the payment is held it says 100,000.
    const { service, payments, unapplied } = setup(paidWithRefund(100_000));
    const result = await service.refunded({ ...failed, recordedMinorWhenListed: 0 });
    expect(result).toEqual({ processed: false, action: "skipped", reason: "stale_refund_measure" });
    expect(payments.rows[0]?.refundedMinor).toBe(100_000);
    expect(unapplied).not.toHaveBeenCalled();
    // Listed again against the record as it now stands, the same report goes through.
    const again = await service.refunded({
      ...failed,
      eventId: "f1-again",
      recordedMinorWhenListed: 100_000,
    });
    expect(again).toEqual({ processed: true, action: "refund_reversed" });
  });

  it("keeps a recorded refund's id while other refunds stand", async () => {
    const { service, payments } = setup({
      status: "refunded",
      payment: { stripeChargeId: "ch_1", refundedMinor: 4_800_000, stripeRefundId: "re_last" },
    });
    await service.refunded({ ...failed, refundedMinor: 1_000_000, reversibleMinor: 3_800_000 });
    expect(payments.rows[0]).toMatchObject({ status: "paid", stripeRefundId: "re_last" });
  });
});

describe("DealPaymentSettlementService.settle marketing conversion", () => {
  function conversions(enqueue = vi.fn(async () => {})) {
    const port = {
      purchaseCaptured: vi.fn(),
      privateSalePaymentSettled: vi.fn(async () => enqueue),
      identityCheckApproved: vi.fn(),
    } satisfies IServerConversions;
    return { port, enqueue };
  }

  it("passes the deal payment's id and amount, and enqueues only after the commit", async () => {
    const { port, enqueue } = conversions();
    const { service } = setup({ serverConversions: port });
    await service.settle(paid);
    expect(port.privateSalePaymentSettled).toHaveBeenCalledExactlyOnceWith(
      { dealPaymentId: "pay-1", valueMinor: 4_800_000, currency: "GBP" },
      expect.anything(),
    );
    expect(port.purchaseCaptured).not.toHaveBeenCalled();
    expect(enqueue).toHaveBeenCalledOnce();
  });

  it("is not called for a repeat of the same event, or for a payment that was already paid", async () => {
    const { port, enqueue } = conversions();
    const { service } = setup({ serverConversions: port });
    await service.settle(paid);
    await service.settle(paid);
    await service.settle({ ...paid, eventId: "evt_2" });
    expect(port.privateSalePaymentSettled).toHaveBeenCalledOnce();
    expect(enqueue).toHaveBeenCalledOnce();
  });

  it("is not called when the amount does not match", async () => {
    const { port } = conversions();
    const { service } = setup({ serverConversions: port });
    await service.settle({ ...paid, amountMinor: 1 });
    expect(port.privateSalePaymentSettled).not.toHaveBeenCalled();
  });

  it("still settles when the port throws", async () => {
    const { port, enqueue } = conversions();
    port.privateSalePaymentSettled.mockRejectedValue(new Error("marketing down"));
    const { service, payments } = setup({ serverConversions: port });
    await expect(service.settle(paid)).resolves.toEqual({
      processed: true,
      action: "payment_intent_succeeded",
    });
    expect(payments.rows[0]).toMatchObject({ status: "paid" });
    expect(enqueue).not.toHaveBeenCalled();
  });
});
