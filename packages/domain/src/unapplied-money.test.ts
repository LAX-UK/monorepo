import { describe, expect, it } from "vitest";
import {
  type UnappliedMoney,
  booksPayoutReturnText,
  misappliedTransferText,
  possibleSourceText,
  unappliedMoneyAggregate,
  unappliedMoneyDedupeKey,
  unappliedMoneyPayload,
  unappliedMoneyWorkItemWording,
  unappliedRefundStanding,
} from "./unapplied-money.js";

const base: UnappliedMoney = {
  reason: "invoice_already_paid",
  paymentId: "pay-1",
  paymentGroupId: null,
  stripePaymentIntentId: "pi_1",
  stripeChargeId: "ch_1",
  stripeCustomerId: null,
  amountCents: 1000,
  currency: "gbp",
};

describe("unappliedMoneyDedupeKey", () => {
  it("keys a transfer applied to another invoice by the ledger entry that applied it, so two applications to one payment are two tasks", () => {
    const money = {
      ...base,
      reason: "transfer_applied_to_other_invoice" as const,
      cashBalanceTransactionId: "ccsbtxn_1",
    };
    expect(unappliedMoneyDedupeKey(money)).toBe("transfer_applied_to_other_invoice:ccsbtxn_1");
    expect(unappliedMoneyDedupeKey({ ...money, cashBalanceTransactionId: "ccsbtxn_2" })).toBe(
      "transfer_applied_to_other_invoice:ccsbtxn_2",
    );
  });

  it("keys card and transfer money by its intent, so a replay is the same task", () => {
    expect(unappliedMoneyDedupeKey(base)).toBe("invoice_already_paid:pi_1");
    expect(unappliedMoneyDedupeKey({ ...base, paymentId: "pay-other" })).toBe(
      "invoice_already_paid:pi_1",
    );
  });

  it("keys balance money by the Stripe event that reported it, not by customer and amount", () => {
    expect(
      unappliedMoneyDedupeKey({
        ...base,
        reason: "customer_balance_unapplied",
        paymentId: null,
        stripePaymentIntentId: null,
        stripeChargeId: null,
        stripeCustomerId: "cus_1",
        stripeEventId: "evt_1:gbp",
      }),
    ).toBe("customer_balance_unapplied:evt_1:gbp");
  });

  it("keys Shop money with no intent by its payment session, then by the Stripe event", () => {
    const shop = {
      ...base,
      reason: "shop_order_paid_after_close" as const,
      paymentId: null,
      stripePaymentIntentId: null,
      stripeChargeId: null,
      stripeEventId: "evt_1",
    };
    expect(unappliedMoneyDedupeKey({ ...shop, shopCheckoutSessionId: "cs_1" })).toBe(
      "shop_order_paid_after_close:cs_1",
    );
    expect(unappliedMoneyDedupeKey(shop)).toBe("shop_order_paid_after_close:evt_1");
  });

  it("the same money for a different reason is a different task", () => {
    expect(unappliedMoneyDedupeKey({ ...base, reason: "amount_mismatch" })).not.toBe(
      unappliedMoneyDedupeKey(base),
    );
  });

  it("the payload carries the key and an upper-case currency", () => {
    expect(unappliedMoneyPayload(base)).toMatchObject({
      currency: "GBP",
      dedupeKey: "invoice_already_paid:pi_1",
    });
  });
});

describe("possibleSourceText", () => {
  const group = { id: "abcdef12-0000-4000-8000-000000000000", status: "paid" as const };

  it("words the suggestion by the payment's state, always as a hedge", () => {
    expect(possibleSourceText(group)).toBe(
      "Possible overpayment of payment PG-ABCDEF12. Check before acting.",
    );
    for (const status of ["open", "processing"] as const) {
      expect(possibleSourceText({ ...group, status })).toBe(
        "May belong to the unpaid payment PG-ABCDEF12. Check before acting.",
      );
    }
  });

  it("says nothing without a suggestion", () => {
    expect(possibleSourceText(null)).toBeNull();
  });
});

describe("unappliedMoneyAggregate", () => {
  it("records a payment's money on the payment, and a group's on the group", () => {
    expect(unappliedMoneyAggregate(base, "key")).toEqual({
      aggregateType: "payment",
      aggregateId: "pay-1",
    });
    expect(unappliedMoneyAggregate({ paymentId: null, paymentGroupId: "grp-1" }, "key")).toEqual({
      aggregateType: "payment_group",
      aggregateId: "grp-1",
    });
  });

  it("records money that belongs to neither, such as a Shop order's, on its own key, so the event that closes it joins the same trail", () => {
    expect(
      unappliedMoneyAggregate(
        { paymentId: null, paymentGroupId: null },
        "shop_order_paid_after_close:pi_1",
      ),
    ).toEqual({
      aggregateType: "payment_group",
      aggregateId: "shop_order_paid_after_close:pi_1",
    });
  });
});

describe("misappliedTransferText", () => {
  it("names both invoices and the reference, without naming the payment provider", () => {
    const text = misappliedTransferText({
      paymentId: "aaaaaaaa-0000-4000-8000-000000000000",
      paymentGroupId: null,
      intendedPaymentId: "bbbbbbbb-0000-4000-8000-000000000000",
      intendedPaymentGroupId: null,
      transferReference: "REF-1",
    });
    expect(text).toContain("sent with invoice PAY-BBBBBBBB's payment reference (reference REF-1)");
    expect(text).toContain("was applied to invoice PAY-AAAAAAAA.");
    expect(text).not.toMatch(/stripe/i);
  });

  it("names a combined payment, and describes an invoice it cannot name", () => {
    const text = misappliedTransferText({
      paymentId: null,
      paymentGroupId: "cccccccc-0000-4000-8000-000000000000",
      intendedPaymentId: null,
      intendedPaymentGroupId: null,
      transferReference: null,
    });
    expect(text).toContain(
      "sent with another invoice's payment reference was applied to combined payment PG-CCCCCCCC.",
    );
  });
});

describe("unappliedMoneyWorkItemWording", () => {
  it("titles a misapplied transfer by what happened and hints at both invoices", () => {
    const wording = unappliedMoneyWorkItemWording({
      reason: "transfer_applied_to_other_invoice",
      paymentId: "aaaaaaaa-0000-4000-8000-000000000000",
      paymentGroupId: null,
      intendedPaymentId: "bbbbbbbb-0000-4000-8000-000000000000",
      intendedPaymentGroupId: null,
      transferReference: "REF-1",
    });
    expect(wording.title).toBe("Bank transfer applied to another invoice");
    expect(wording.hint).toContain("PAY-BBBBBBBB");
    expect(wording.hint).toContain("PAY-AAAAAAAA");
  });

  it("keeps the general title and the possible-source hint for other money", () => {
    expect(
      unappliedMoneyWorkItemWording({
        reason: "customer_balance_unapplied",
        paymentId: null,
        paymentGroupId: null,
        possibleGroup: null,
      }),
    ).toEqual({ title: "Money received that could not be applied", hint: null });
  });

  it("tells finance to check the unresolved LAX payment first on a Books payment reported after its hold", () => {
    const books = {
      reason: "books_payment_recorded_by_hand" as const,
      paymentId: null,
      paymentGroupId: null,
    };
    expect(unappliedMoneyWorkItemWording({ ...books, booksPossiblyLaxOwn: true }).hint).toMatch(
      /^Possibly LAX's own payment.*Check that unresolved LAX payment/,
    );
    expect(unappliedMoneyWorkItemWording(books).hint).toBeNull();
    expect(
      unappliedMoneyWorkItemWording({
        reason: "customer_balance_unapplied",
        paymentId: null,
        paymentGroupId: null,
        booksPossiblyLaxOwn: true,
      }).hint,
    ).toBeNull();
  });
});

describe("an invoice refunded on a combined payment with courier delivery", () => {
  const money: UnappliedMoney = {
    ...base,
    reason: "group_invoice_refunded_with_delivery",
    paymentGroupId: "grp-1",
    invoiceRefundKey: "pay-1:2500",
    amountCents: 2500,
  };

  it("is one task per refunded total of the invoice, not one per charge", () => {
    expect(unappliedMoneyDedupeKey(money)).toBe("group_invoice_refunded_with_delivery:pay-1:2500");
    expect(unappliedMoneyDedupeKey({ ...money, invoiceRefundKey: "pay-1:4000" })).toBe(
      "group_invoice_refunded_with_delivery:pay-1:4000",
    );
  });

  it("tells finance the courier charge was not refunded with the invoice", () => {
    const wording = unappliedMoneyWorkItemWording(money);
    expect(wording.title).toBe("Invoice refunded on a payment that included courier delivery");
    expect(wording.hint).toContain("The courier charge was not refunded with it.");
  });
});

describe("unappliedRefundStanding", () => {
  it.each([
    ["no refund", 0, 0, "none"],
    ["a refund that failed (nothing back, nothing pending)", 0, 0, "none"],
    ["a refund still pending", 0, 1000, "pending"],
    ["a part refund that went through", 400, 0, "part"],
    ["a part refund with the rest pending", 400, 600, "pending"],
    ["the whole amount back", 1000, 0, "whole"],
    ["more than the amount back", 1500, 0, "whole"],
  ])("%s is %s", (_name, refundedPence, unsettledPence, standing) => {
    expect(unappliedRefundStanding({ refundedPence, unsettledPence }, 1000)).toBe(standing);
  });
});

describe("booksPayoutReturnText", () => {
  const money = {
    reason: "books_payout_money_recovered" as const,
    stripeTransferId: null,
    accountingReference: "LAX-BID-BPAY-p1",
  };

  it("names the seller when known, what happened, the Books payment and what to do", () => {
    expect(booksPayoutReturnText(money, "Gallery (fixture)")).toBe(
      "Seller: Gallery (fixture). A seller paid money back after Zoho Books recorded a payout to them as paid. Books payment LAX-BID-BPAY-p1. Nothing was changed in Books. Record it there by hand, then mark this handled.",
    );
  });

  it("is only for returned payout money", () => {
    expect(booksPayoutReturnText({ ...money, reason: "amount_mismatch" })).toBeNull();
  });
});
