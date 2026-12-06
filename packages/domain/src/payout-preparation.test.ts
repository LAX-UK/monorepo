import { describe, expect, it } from "vitest";
import type { PayoutClearingSettings } from "./payout-clearing.js";
import {
  evaluatePendingSale,
  openPayoutPosition,
  paymentDay,
  pendingSaleClearing,
  preparationReadiness,
} from "./payout-preparation.js";

const SETTINGS: PayoutClearingSettings = {
  holdDays: { stripe: 7, recorded_bank_transfer: 0, private_sale_bank_reference: 0 },
  settlementPeriodBusinessDays: 10,
  settlementStart: "cleared_date",
};
const UNSET: PayoutClearingSettings = {
  holdDays: { stripe: null, recorded_bank_transfer: null, private_sale_bank_reference: null },
  settlementPeriodBusinessDays: 10,
  settlementStart: null,
};

describe("preparationReadiness", () => {
  it("is preparable once every hold, the period and the start are set", () => {
    expect(preparationReadiness(SETTINGS)).toEqual({ preparable: true });
  });

  it("is not preparable while any is unset, and says which", () => {
    const result = preparationReadiness(UNSET);
    expect(result.preparable).toBe(false);
    if (result.preparable) return;
    expect(result.blockers.map((b) => b.code)).toEqual([
      "hold_unset",
      "hold_unset",
      "hold_unset",
      "settlement_start_unset",
    ]);
    expect(preparationReadiness({ ...SETTINGS, settlementStart: null }).preparable).toBe(false);
    expect(
      preparationReadiness({
        ...SETTINGS,
        holdDays: { ...SETTINGS.holdDays, recorded_bank_transfer: null },
      }).preparable,
    ).toBe(false);
  });
});

describe("paymentDay", () => {
  it("dates a card payment by its London day, not its UTC day", () => {
    // 23:30 UTC on a summer day is already the next day in London; in winter it is not.
    expect(paymentDay({ method: "stripe", capturedAt: new Date("2026-06-10T23:30:00Z") })).toBe(
      "2026-06-11",
    );
    expect(paymentDay({ method: "stripe", capturedAt: new Date("2026-12-10T23:30:00Z") })).toBe(
      "2026-12-10",
    );
  });

  it("dates a recorded transfer by the day it was received, whatever the day it was recorded", () => {
    expect(
      paymentDay({
        method: "recorded_bank_transfer",
        receivedOn: "2026-12-01",
        capturedAt: new Date("2026-12-05T10:00:00Z"),
      }),
    ).toBe("2026-12-01");
  });

  it("has no day when the facts do not give one", () => {
    expect(paymentDay({ method: "stripe", capturedAt: null })).toBeNull();
    expect(paymentDay({ method: "recorded_bank_transfer" })).toBeNull();
  });
});

describe("evaluatePendingSale", () => {
  const card = { method: "stripe" as const, disputeOpen: false, termsHeldReason: null };

  it("joins on the cleared day itself, with the dates the line stores", () => {
    const sale = { ...card, capturedAt: new Date("2026-12-01T10:00:00Z") };
    expect(evaluatePendingSale(sale, SETTINGS, "2026-12-08")).toEqual({
      joins: true,
      paidOn: "2026-12-01",
      clearedOn: "2026-12-08",
      // Ten working days from the cleared day, Tuesday 8 December.
      payBy: "2026-12-22",
    });
  });

  it("waits while it is still clearing, and says when it clears", () => {
    const sale = { ...card, capturedAt: new Date("2026-12-01T10:00:00Z") };
    expect(evaluatePendingSale(sale, SETTINGS, "2026-12-07")).toEqual({
      joins: false,
      blockers: [{ code: "clearing", clearsOn: "2026-12-08" }],
    });
  });

  it("joins a recorded transfer on the day it was received when its hold is zero", () => {
    const sale = {
      method: "recorded_bank_transfer" as const,
      receivedOn: "2026-12-04",
      capturedAt: new Date("2026-12-05T09:00:00Z"),
      disputeOpen: false,
      termsHeldReason: null,
    };
    const decision = evaluatePendingSale(sale, SETTINGS, "2026-12-04");
    expect(decision).toMatchObject({ joins: true, paidOn: "2026-12-04", clearedOn: "2026-12-04" });
  });

  it("keeps a sale out for an open dispute or held seller terms, with every reason", () => {
    const sale = {
      ...card,
      capturedAt: new Date("2026-11-01T10:00:00Z"),
      disputeOpen: true,
      termsHeldReason: "Seller agreement not signed",
    };
    expect(evaluatePendingSale(sale, SETTINGS, "2026-12-08")).toEqual({
      joins: false,
      blockers: [
        { code: "dispute_open" },
        { code: "terms_held", reason: "Seller agreement not signed" },
      ],
    });
  });

  it("never joins while a setting is unset", () => {
    const sale = { ...card, capturedAt: new Date("2026-11-01T10:00:00Z") };
    const decision = evaluatePendingSale(sale, UNSET, "2027-01-01");
    expect(decision.joins).toBe(false);
    if (decision.joins) return;
    expect(decision.blockers[0]?.code).toBe("settings_unset");
  });

  it("does not join a sale whose payment day is unknown, and says so", () => {
    expect(evaluatePendingSale({ ...card, capturedAt: null }, SETTINGS, "2027-01-01")).toEqual({
      joins: false,
      blockers: [{ code: "payment_date_unknown" }],
    });
  });

  it("exposes the clearing of a waiting sale for listing", () => {
    expect(
      pendingSaleClearing(
        { method: "stripe", capturedAt: new Date("2026-12-01T10:00:00Z") },
        SETTINGS,
      ),
    ).toMatchObject({ status: "ok", clearedOn: "2026-12-08" });
  });
});

describe("openPayoutPosition", () => {
  const open = (payoutId: string, over: Partial<{ failureReason: string | null }> = {}) => ({
    payoutId,
    status: "scheduled" as const,
    failureReason: null,
    outsideStripeApproved: false,
    ...over,
  });

  it("has none when the seller has no scheduled payout, or only payouts that stopped taking lines", () => {
    expect(openPayoutPosition([])).toEqual({ state: "none" });
    expect(openPayoutPosition([{ ...open("a"), status: "in_transit" }])).toEqual({ state: "none" });
  });

  it("has one open payout", () => {
    expect(openPayoutPosition([open("a")])).toEqual({ state: "open", payoutId: "a" });
  });

  it("is frozen while an approval to pay outside Stripe is in force or a transfer's outcome is unknown", () => {
    expect(
      openPayoutPosition([open("a", {})].map((p) => ({ ...p, outsideStripeApproved: true }))),
    ).toEqual({ state: "frozen", payoutId: "a" });
    expect(
      openPayoutPosition([open("a", { failureReason: "stripe_transfer_outcome_unknown: lost" })]),
    ).toEqual({ state: "frozen", payoutId: "a" });
  });

  it("needs combining when there is more than one, whatever state they are in", () => {
    expect(openPayoutPosition([open("a"), open("b")])).toEqual({
      state: "needs_combining",
      payoutIds: ["a", "b"],
    });
  });
});
