import type { PaymentRecord } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { gbpAmountToPence } from "../lib/decimal-money.js";
import type { ISettlementCompliancePolicy } from "./aml/settlement-compliance.policy.js";
import { presentMyPayments } from "./payment-me-presenter.js";
import { PaymentTierPolicy, parsePaymentTierLimits } from "./payment/payment-tier.policy.js";

describe("presentMyPayments", () => {
  const policy = new PaymentTierPolicy(
    parsePaymentTierLimits({
      STRIPE_CARD_CHECKOUT_MAX: 100_000,
      STRIPE_MANUAL_REVIEW_MIN: 500_000,
      STRIPE_ABSOLUTE_MAX: 999_999.99,
    }),
  );

  const row: PaymentRecord = {
    id: "pay-1",
    lotId: "lot-1",
    buyerId: "buyer-1",
    amount: "125.00",
    platformFee: "6.25",
    sellerLegalEntityId: "le-seller",
    stripePaymentIntentId: null,
    stripeChargeId: null,
    stripeRefundId: null,
    status: "pending",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    heldMoneyReceivedAt: null,
  };

  it("includes checkoutRail for pending card-tier amounts", async () => {
    const out = await presentMyPayments(
      [row],
      new Map([
        [
          "lot-1",
          {
            id: "lot-1",
            title: "Blue Study",
            images: [],
          } as never,
        ],
      ]),
      undefined,
      { paymentTierPolicy: policy },
    );
    expect(out[0]?.checkoutRail).toBe("card");
    expect(out[0]?.manualReviewReason).toBeNull();
  });

  it("includes manualReviewReason for requires_manual_review rows", async () => {
    const reviewRow: PaymentRecord = {
      ...row,
      amount: "600000.00",
      status: "requires_manual_review",
    };
    const out = await presentMyPayments(
      [reviewRow],
      new Map([["lot-1", { id: "lot-1", title: "Lot", images: [] } as never]]),
      undefined,
      {
        paymentTierPolicy: policy,
        sellerArchivedByEntityId: new Map([["le-seller", false]]),
      },
    );
    expect(out[0]?.checkoutRail).toBeNull();
    expect(out[0]?.manualReviewReason).toBe("high_value");
    expect(gbpAmountToPence(reviewRow.amount)).toBeGreaterThanOrEqual(50_000_000);
  });

  it("surfaces AML hold on pending payments via compliance evaluation", async () => {
    const settlementCompliance: ISettlementCompliancePolicy = {
      evaluate: vi.fn().mockResolvedValue({ hold: true, reason: "aml_hold" }),
      peek: vi.fn().mockResolvedValue({ hold: true, reason: "aml_hold" }),
    };
    const out = await presentMyPayments(
      [row],
      new Map([["lot-1", { id: "lot-1", title: "Lot", images: [] } as never]]),
      undefined,
      {
        paymentTierPolicy: policy,
        sellerArchivedByEntityId: new Map([["le-seller", false]]),
        settlementCompliance,
      },
    );
    expect(out[0]?.manualReviewReason).toBe("aml_hold");
    expect(out[0]?.checkoutRail).toBeNull();
  });
});

describe("presentMyPayments invoice", () => {
  const base: PaymentRecord = {
    id: "pay-1",
    lotId: "lot-1",
    buyerId: "buyer-1",
    amount: "125.00",
    platformFee: "6.25",
    sellerLegalEntityId: "le-seller",
    stripePaymentIntentId: null,
    stripeChargeId: null,
    stripeRefundId: null,
    status: "captured",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    heldMoneyReceivedAt: null,
  };
  const lots = new Map([["lot-1", { id: "lot-1", title: "Lot", images: [] } as never]]);

  it("shows the invoice Books issued, from LAX's copy, to a member who may download it", async () => {
    const out = await presentMyPayments([base], lots, undefined, {
      invoiceCopies: new Map([
        ["pay-1", { kind: "books", number: "LAX-INV-000123", documentId: "doc-1" }],
      ]),
      mayDownloadInvoice: () => true,
    });
    expect(out[0]?.invoiceNumber).toBe("LAX-INV-000123");
    expect(out[0]?.invoiceDocumentId).toBe("doc-1");
    expect(out[0]?.invoiceLink).toBe("books_copy");
  });

  it("shows LAX's own invoice while Books is not live", async () => {
    const out = await presentMyPayments([base], lots, undefined, {
      invoiceCopies: new Map([["pay-1", { kind: "lax", number: "INV-77", documentId: null }]]),
      mayDownloadInvoice: () => true,
    });
    expect(out[0]?.invoiceNumber).toBe("INV-77");
    expect(out[0]?.invoiceDocumentId).toBeNull();
    expect(out[0]?.invoiceLink).toBe("lax_invoice");
  });

  it("keeps the number but offers no download to a member who may not take it", async () => {
    const copies = new Map([
      ["pay-1", { kind: "books" as const, number: "LAX-INV-000123", documentId: "doc-1" }],
    ]);
    for (const options of [
      { invoiceCopies: copies, mayDownloadInvoice: () => false },
      { invoiceCopies: copies },
    ]) {
      const out = await presentMyPayments([base], lots, undefined, options);
      expect(out[0]?.invoiceNumber).toBe("LAX-INV-000123");
      expect(out[0]?.invoiceDocumentId).toBeNull();
      expect(out[0]?.invoiceLink).toBeNull();
    }
  });

  it("never shows a Xero number or link, even when the payment record carries them", async () => {
    const withXero: PaymentRecord = {
      ...base,
      xeroInvoiceNumber: "INV-XERO-1",
      xeroOnlineInvoiceUrl: "https://go.xero.com/invoice/1",
    };
    const out = await presentMyPayments([withXero], lots, undefined, {});
    expect(out[0]?.invoiceNumber).toBeNull();
    expect(out[0]?.invoiceDocumentId).toBeNull();
    expect(out[0]?.invoiceLink).toBeNull();
    expect(JSON.stringify(out)).not.toMatch(/xero/i);
    expect(Object.keys(out[0] ?? {})).not.toContain("invoiceUrl");
  });
});
