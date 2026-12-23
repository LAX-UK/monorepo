import type { PaymentTierLimits } from "@auction/domain";
import type { BidInvoiceRecord } from "@auction/persistence/interfaces";
import type { BillToContext, LegalEntityMemberRole } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import {
  INVOICE_EMAIL_INVOICE_MISSING_EVENT,
  INVOICE_EMAIL_LINES_MISMATCH_EVENT,
  INVOICE_EMAIL_SKIPPED_EVENT,
  PaymentInvoiceDetailsReader,
  type PaymentInvoiceRequest,
} from "./payment-invoice-details.reader.js";

const PAYMENT = "pay-1";
const LOT = "lot-1";
const ACCOUNT = "acct-1";
const MEMBER = "member-1";

const LIMITS: PaymentTierLimits = {
  cardMaxPence: 500_000,
  manualReviewMinPence: 2_000_000,
  absoluteMaxPence: 5_000_000,
  minPence: 30,
};

const BILL_TO: BillToContext = {
  kind: "organisation",
  billToName: "Northbank Ltd",
  addressLines: ["1 High St"],
  vatLine: "VAT: GB123456789",
  addressIncomplete: false,
  poReference: null,
};

function invoice(overrides: Partial<BidInvoiceRecord> = {}): BidInvoiceRecord {
  return {
    id: "inv-1",
    lotId: LOT,
    buyerLegalEntityId: ACCOUNT,
    sellerLegalEntityId: "seller-1",
    totalPence: 150_000,
    raisedAt: new Date("2026-11-11T12:00:00Z"),
    dueAt: new Date("2026-11-18T23:59:59Z"),
    pricingPolicyId: null,
    number: "LAX-BID-000123",
    source: "raised",
    voidedAt: null,
    lines: [
      { kind: "hammer", label: "Hammer price", ratePercent: null, amountPence: 120_000 },
      { kind: "buyers_premium", label: "Buyer's premium", ratePercent: "25", amountPence: 30_000 },
    ],
    ...overrides,
  };
}

function setup(
  options: {
    invoice?: BidInvoiceRecord | null;
    role?: LegalEntityMemberRole | null;
    readFails?: boolean;
  } = {},
) {
  const found = options.invoice === undefined ? invoice() : options.invoice;
  const resolveForPayment = vi.fn(async () => ({ billTo: BILL_TO, warnings: [] }));
  const metrics = { record: vi.fn() };
  const log = { warn: vi.fn() };
  const reader = new PaymentInvoiceDetailsReader({
    invoices: {
      findLiveByLotAndBuyerAccount: async () => found,
      findByPaymentIds: async () => {
        if (options.readFails) throw new Error("db down");
        return new Map(found ? [[PAYMENT, found]] : []);
      },
    },
    lots: {
      findById: async () => ({ title: "Blue Vase", lotNumber: 12 }) as never,
    },
    accounts: {
      findById: async () => ({ legalName: "Northbank Ltd", displayName: "Northbank" }) as never,
    },
    memberships: { findActiveMemberRole: async () => options.role ?? null },
    limits: LIMITS,
    addressing: { resolveForPayment },
    metrics,
    log,
  });
  return { reader, resolveForPayment, metrics, log };
}

const request = (overrides: Partial<PaymentInvoiceRequest> = {}): PaymentInvoiceRequest => ({
  paymentId: PAYMENT,
  lotId: LOT,
  buyerLegalEntityId: ACCOUNT,
  recipientUserId: MEMBER,
  ...overrides,
});

describe("PaymentInvoiceDetailsReader viewer", () => {
  it.each(["owner", "admin", "finance"] as const)(
    "gives a %s the full bill-to and the invoice number",
    async (role) => {
      const { reader } = setup({ role });
      const found = await reader.forPayment(request());
      expect(found).toMatchObject({
        kind: "ready",
        details: { viewer: "payer", number: "LAX-BID-000123", billTo: BILL_TO },
      });
    },
  );

  it("gives a private collector who owns their own account the full bill-to, never the informed view", async () => {
    const personal: BillToContext = {
      kind: "individual",
      billToName: "Ada Lovelace",
      addressLines: ["10 Baker St"],
      vatLine: null,
      addressIncomplete: false,
      poReference: null,
    };
    const { reader, resolveForPayment } = setup({ role: "owner" });
    resolveForPayment.mockResolvedValueOnce({ billTo: personal, warnings: [] });
    const found = await reader.forPayment(request());
    expect(found).toMatchObject({
      kind: "ready",
      details: { viewer: "payer", number: "LAX-BID-000123", billTo: personal },
    });
  });

  it("gives a buyer agent no bill-to and no number, and never reads the address", async () => {
    const { reader, resolveForPayment } = setup({ role: "buyer_agent" });
    const found = await reader.forPayment(request());
    expect(found).toMatchObject({
      kind: "ready",
      details: { viewer: "informed", number: null, billTo: null, accountName: "Northbank Ltd" },
    });
    expect(resolveForPayment).not.toHaveBeenCalled();
  });

  it("treats someone with no active membership as informed", async () => {
    const { reader } = setup({ role: null });
    const found = await reader.forPayment(request());
    expect(found).toMatchObject({ kind: "ready", details: { viewer: "informed", billTo: null } });
  });

  it("gives the billing inbox the payer's copy", async () => {
    const { reader } = setup({ role: null });
    const found = await reader.forPayment(request({ recipientUserId: null }));
    expect(found).toMatchObject({ kind: "ready", details: { viewer: "payer", billTo: BILL_TO } });
  });
});

describe("PaymentInvoiceDetailsReader faults and skips", () => {
  it("reports a missing invoice and skips it, since retrying cannot create one", async () => {
    const { reader, metrics, log } = setup({ invoice: null, role: "owner" });
    expect(await reader.forPayment(request())).toEqual({ kind: "skip", reason: "missing" });
    expect(metrics.record).toHaveBeenCalledWith(INVOICE_EMAIL_INVOICE_MISSING_EVENT);
    expect(log.warn).toHaveBeenCalled();
  });

  it("treats a notice that names no payment or lot as a missing invoice", async () => {
    const { reader, metrics } = setup({ role: "owner" });
    expect(await reader.forPayment(request({ paymentId: null }))).toEqual({
      kind: "skip",
      reason: "missing",
    });
    expect(await reader.forPayment(request({ lotId: null }))).toEqual({
      kind: "skip",
      reason: "missing",
    });
    expect(metrics.record).toHaveBeenCalledTimes(2);
  });

  it("lets a transient read error through, so the outbox retries it", async () => {
    const { reader } = setup({ role: "owner", readFails: true });
    await expect(reader.forPayment(request())).rejects.toThrow("db down");
  });

  it("skips a voided invoice", async () => {
    const { reader, metrics } = setup({
      invoice: invoice({ voidedAt: new Date() }),
      role: "owner",
    });
    expect(await reader.forPayment(request())).toEqual({ kind: "skip", reason: "voided" });
    expect(metrics.record).toHaveBeenCalledWith(INVOICE_EMAIL_SKIPPED_EVENT);
  });

  it("skips an invoice of another lot", async () => {
    const { reader } = setup({ invoice: invoice({ lotId: "lot-2" }), role: "owner" });
    expect(await reader.forPayment(request())).toEqual({ kind: "skip", reason: "other_lot" });
  });

  it("skips an invoice of another account, so its bill-to never reaches this account's inbox", async () => {
    const { reader, resolveForPayment } = setup({
      invoice: invoice({ buyerLegalEntityId: "acct-2" }),
      role: "owner",
    });
    expect(await reader.forPayment(request())).toEqual({ kind: "skip", reason: "other_account" });
    expect(resolveForPayment).not.toHaveBeenCalled();
  });
});

describe("PaymentInvoiceDetailsReader lines", () => {
  it("keeps the stored lines when they add up to the total", async () => {
    const { reader } = setup({ role: "owner" });
    const found = await reader.forPayment(request());
    expect(found).toMatchObject({ kind: "ready", details: { totalPence: 150_000 } });
    if (found.kind === "ready") expect(found.details.lines).toHaveLength(2);
  });

  it("drops the lines and reports when they do not add up, keeping the total", async () => {
    const { reader, metrics } = setup({ invoice: invoice({ totalPence: 151_000 }), role: "owner" });
    const found = await reader.forPayment(request());
    expect(found).toMatchObject({ kind: "ready", details: { totalPence: 151_000, lines: [] } });
    expect(metrics.record).toHaveBeenCalledWith(INVOICE_EMAIL_LINES_MISMATCH_EVENT);
  });
});

describe("PaymentInvoiceDetailsReader ways to pay", () => {
  it("offers card and bank transfer under the card limit", async () => {
    const { reader } = setup({ role: "owner" });
    const found = await reader.forPayment(request());
    expect(found).toMatchObject({
      details: { payWith: { card: true, bankTransfer: true, checkedFirst: false } },
    });
  });

  it("offers bank transfer only over the card limit", async () => {
    const { reader } = setup({
      invoice: invoice({
        totalPence: 600_000,
        lines: [{ kind: "hammer", label: "Hammer price", ratePercent: null, amountPence: 600_000 }],
      }),
      role: "owner",
    });
    const found = await reader.forPayment(request());
    expect(found).toMatchObject({
      details: { payWith: { card: false, bankTransfer: true, checkedFirst: false } },
    });
  });

  it("says a high-value payment is checked first", async () => {
    const { reader } = setup({
      invoice: invoice({
        totalPence: 2_500_000,
        lines: [
          { kind: "hammer", label: "Hammer price", ratePercent: null, amountPence: 2_500_000 },
        ],
      }),
      role: "owner",
    });
    const found = await reader.forPayment(request());
    expect(found).toMatchObject({
      details: { payWith: { card: false, bankTransfer: true, checkedFirst: true } },
    });
  });
});

describe("PaymentInvoiceDetailsReader dueAtForLot", () => {
  it("gives the stored due date of the lot's live invoice", async () => {
    const { reader } = setup();
    expect(await reader.dueAtForLot(LOT, ACCOUNT)).toEqual(new Date("2026-11-18T23:59:59Z"));
  });

  it("gives nothing while the lot has no invoice, rather than a worked-out date", async () => {
    const { reader, metrics } = setup({ invoice: null });
    expect(await reader.dueAtForLot(LOT, ACCOUNT)).toBeNull();
    expect(metrics.record).not.toHaveBeenCalled();
  });
});
