import { describe, expect, it } from "vitest";
import type { DocumentRecord } from "../lifecycle.js";
import {
  type PayoutPaymentInBooks,
  type PayoutReturnFacts,
  paymentBooking,
  projectBidPayoutMoneyReturned,
} from "./payout-returns.js";
import { PAYOUT_RETURN_KINDS } from "./projection.js";

const core = { kind: "bill_payment", reference: "LAX-BID-BPAY-p1", attempts: 1 } as const;
const issued = { number: "BP-1", providerId: "1", pdfRef: null };
const review = { ...core, status: "needs_review", reason: "x" } as const;

describe("paymentBooking", () => {
  it.each<[DocumentRecord | null, string]>([
    [null, "not_booked"],
    [{ ...core, status: "cancelled" }, "not_booked"],
    [{ ...core, status: "failed", reason: "refused" }, "not_booked"],
    [{ ...review, lookup: "clear", issued: null, mismatch: null }, "not_booked"],
    [{ ...core, status: "pending" }, "in_flight"],
    [{ ...core, status: "sending", lease: { token: "t", expiresAtMs: 1 } }, "in_flight"],
    [{ ...core, status: "unknown", settlesAtMs: 1 }, "in_flight"],
    [{ ...core, status: "issued", issued }, "booked"],
    [{ ...review, lookup: "clear", issued, mismatch: null }, "booked"],
    [{ ...review, lookup: "owed", settlesAtMs: 1 }, "booked"],
  ])("reads %o as %s", (record, booking) => {
    expect(paymentBooking(record)).toBe(booking);
  });
});

const payment = (over: Partial<PayoutPaymentInBooks> = {}): PayoutPaymentInBooks => ({
  payoutId: "p1",
  stripeTransferId: "tr_payout",
  reference: "LAX-BID-BPAY-p1",
  booking: "booked",
  grossPence: 104_048,
  ...over,
});

const facts = (over: Partial<PayoutReturnFacts> = {}): PayoutReturnFacts => ({
  kind: "transfer_reversed",
  sellerId: "s1",
  stripeTransferId: "tr_1",
  amountPence: 500,
  payments: [payment()],
  ...over,
});

describe("projectBidPayoutMoneyReturned", () => {
  it.each(PAYOUT_RETURN_KINDS)("tells a person of %s once booked, with no document", (kind) => {
    expect(projectBidPayoutMoneyReturned(facts({ kind }))).toEqual({
      ok: true,
      value: {
        documents: [],
        returned: [
          {
            kind,
            payoutId: "p1",
            sellerId: "s1",
            stripeTransferId: "tr_1",
            amountPence: 500,
            billPaymentReference: "LAX-BID-BPAY-p1",
          },
        ],
      },
    });
  });

  it("takes a whole reversal's amount and transfer from the booked payment", () => {
    const result = projectBidPayoutMoneyReturned(
      facts({ kind: "payout_reversed", amountPence: null, stripeTransferId: null }),
    );
    expect(result.ok && result.value.returned?.[0]).toMatchObject({
      amountPence: 104_048,
      stripeTransferId: "tr_payout",
    });
  });

  it.each([[[]], [[payment({ booking: "not_booked", grossPence: 0 })]]])(
    "does nothing while no payment is booked",
    (payments) => {
      expect(projectBidPayoutMoneyReturned(facts({ payments }))).toEqual({
        ok: true,
        value: { documents: [] },
      });
    },
  );

  it("waits while a payment is on its way, unless an earlier one is already booked", () => {
    const waiting = payment({ booking: "in_flight", reference: "LAX-BID-BPAY-p2", payoutId: "p2" });
    expect(projectBidPayoutMoneyReturned(facts({ payments: [waiting] }))).toMatchObject({
      ok: false,
      refusal: { code: "payment_in_flight" },
    });
    const result = projectBidPayoutMoneyReturned(facts({ payments: [waiting, payment()] }));
    expect(result.ok && result.value.returned?.[0]?.payoutId).toBe("p1");
  });

  it("refuses an amount that is not a positive number of pence", () => {
    expect(projectBidPayoutMoneyReturned(facts({ amountPence: 0 }))).toMatchObject({
      ok: false,
      refusal: { code: "bad_facts" },
    });
  });
});
