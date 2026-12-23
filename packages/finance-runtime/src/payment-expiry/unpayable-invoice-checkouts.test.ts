import { describe, expect, it, vi } from "vitest";
import type { ProviderMoneyState } from "./provider-money-state.js";
import {
  CHECKOUT_SESSION_MAX_OPEN_MS,
  UnpayableInvoiceCheckouts,
} from "./unpayable-invoice-checkouts.js";

const DB_NOW = new Date("2026-12-01T10:00:00Z");

type Current = { status: string; paymentGroupId: string | null };

function build(input: {
  candidates: { paymentId: string; checkoutSessionIds: string[] }[];
  current?: Record<string, Current | null>;
  state?: ProviderMoneyState;
}) {
  const listUnpayableWithUnclosedCheckout = vi.fn(async () => input.candidates);
  const closeAndRead = vi.fn(async () => input.state ?? ({ kind: "no_money" } as const));
  const markClosed = vi.fn(async () => undefined);
  const onFailure = vi.fn();
  const svc = new UnpayableInvoiceCheckouts({
    payments: {
      databaseNow: vi.fn(async () => DB_NOW),
      findForExpiry: vi.fn(async (id: string) => {
        const current =
          input.current && id in input.current
            ? input.current[id]
            : { status: "cancelled", paymentGroupId: null };
        if (!current) return null;
        return {
          ...current,
          amountPence: 10_000,
          stripePaymentIntentId: `pi_${id}`,
          buyerLegalEntityId: "le-1",
          dueAt: null,
        };
      }),
    },
    sessions: { markClosed },
    provider: { closeAndRead },
    listUnpayableWithUnclosedCheckout,
    onFailure,
  });
  return { svc, listUnpayableWithUnclosedCheckout, closeAndRead, markClosed, onFailure };
}

describe("UnpayableInvoiceCheckouts", () => {
  it("closes a cancelled invoice's checkout that a failed close left open, and marks it closed", async () => {
    const { svc, listUnpayableWithUnclosedCheckout, closeAndRead, markClosed } = build({
      candidates: [{ paymentId: "pay-1", checkoutSessionIds: ["cs_a", "cs_b"] }],
    });

    expect(await svc.sweep()).toEqual({
      checked: 1,
      closed: 1,
      alreadyClosed: 0,
      paid: 0,
      inFlight: 0,
      notClosed: 0,
      failed: 0,
    });
    // Only sessions Stripe may still hold open are looked at.
    expect(listUnpayableWithUnclosedCheckout).toHaveBeenCalledWith(
      new Date(DB_NOW.getTime() - CHECKOUT_SESSION_MAX_OPEN_MS),
      200,
    );
    expect(closeAndRead).toHaveBeenCalledWith({
      paymentId: "pay-1",
      paymentIntentId: "pi_pay-1",
      checkoutSessionIds: ["cs_a", "cs_b"],
    });
    expect(markClosed).toHaveBeenCalledWith("cs_a");
    expect(markClosed).toHaveBeenCalledWith("cs_b");
  });

  it("closes the own checkout of an invoice in manual review, or now paid through Pay several", async () => {
    const { svc, closeAndRead } = build({
      candidates: [
        { paymentId: "pay-review", checkoutSessionIds: ["cs_r"] },
        { paymentId: "pay-grouped", checkoutSessionIds: ["cs_g"] },
      ],
      current: {
        "pay-review": { status: "requires_manual_review", paymentGroupId: null },
        "pay-grouped": { status: "pending", paymentGroupId: "grp-1" },
      },
    });
    expect(await svc.sweep()).toMatchObject({ checked: 2, closed: 2 });
    expect(closeAndRead).toHaveBeenCalledTimes(2);
  });

  it("leaves an invoice that is payable on its own again, or gone, untouched", async () => {
    const { svc, closeAndRead, markClosed } = build({
      candidates: [
        { paymentId: "pay-released", checkoutSessionIds: ["cs_1"] },
        { paymentId: "pay-gone", checkoutSessionIds: ["cs_2"] },
      ],
      current: {
        "pay-released": { status: "pending", paymentGroupId: null },
        "pay-gone": null,
      },
    });
    expect(await svc.sweep()).toMatchObject({ checked: 2, closed: 0, notClosed: 0 });
    expect(closeAndRead).not.toHaveBeenCalled();
    expect(markClosed).not.toHaveBeenCalled();
  });

  it("keeps the session for the next run when Stripe could not confirm it closed", async () => {
    const { svc, markClosed } = build({
      candidates: [{ paymentId: "pay-1", checkoutSessionIds: ["cs_a"] }],
      state: { kind: "unknown", error: "stripe down" },
    });
    expect(await svc.sweep()).toMatchObject({ closed: 0, notClosed: 1 });
    expect(markClosed).not.toHaveBeenCalled();
  });

  it("marks sessions closed, without counting a close, when money already reached the invoice", async () => {
    const { svc, markClosed } = build({
      candidates: [{ paymentId: "pay-1", checkoutSessionIds: ["cs_a"] }],
      state: {
        kind: "paid",
        paymentIntentId: "pi_1",
        chargeId: "ch_1",
        amountReceivedPence: 10_000,
      },
    });
    expect(await svc.sweep()).toMatchObject({ closed: 0, paid: 1 });
    expect(markClosed).toHaveBeenCalledWith("cs_a");
  });

  it("runs again safely: a session already closed is counted as such", async () => {
    const { svc } = build({
      candidates: [{ paymentId: "pay-1", checkoutSessionIds: ["cs_a"] }],
      state: { kind: "no_money", alreadyClosed: true },
    });
    expect(await svc.sweep()).toMatchObject({ closed: 0, alreadyClosed: 1 });
  });

  it("reports an invoice whose close throws and still closes the rest", async () => {
    const { svc, closeAndRead, onFailure } = build({
      candidates: [
        { paymentId: "pay-1", checkoutSessionIds: ["cs_a"] },
        { paymentId: "pay-2", checkoutSessionIds: ["cs_b"] },
      ],
    });
    closeAndRead.mockRejectedValueOnce(new Error("boom"));
    expect(await svc.sweep()).toMatchObject({ checked: 2, closed: 1, failed: 1 });
    expect(onFailure).toHaveBeenCalledWith(expect.objectContaining({ paymentId: "pay-1" }));
  });
});
