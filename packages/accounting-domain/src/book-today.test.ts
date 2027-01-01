import { describe, expect, it } from "vitest";
import { asBooked, bookTodayMove, bookedOn, documentDate } from "./book-today.js";
import { type AccountingDocument, buildContact, buildInvoice, laxReference } from "./document.js";
import { type DocumentRecord, newRecord, parkedRecord } from "./lifecycle.js";

const TODAY = "2027-01-05";

function must<T>(result: { ok: true; value: T } | { ok: false }): T {
  if (!result.ok) throw new Error("fixture refused");
  return result.value;
}

const buyer = must(laxReference("bid", "contact", "buyer-1"));

const invoice = must(
  buildInvoice({
    product: "bid",
    sourceId: "inv-1",
    contactReference: buyer,
    issuedOn: "2026-11-12",
    dueOn: "2026-11-26",
    lines: [
      {
        description: "Hammer price",
        quantity: 1,
        unitNetPence: 5_000,
        treatment: "margin_scheme",
        role: "goods",
      },
    ],
  }),
);

const creditNote: AccountingDocument = {
  kind: "credit_note",
  product: "bid",
  entity: invoice.entity,
  reference: "LAX-BID-CN-cn-1",
  amountsAre: "tax_inclusive",
  contactReference: buyer,
  invoiceReference: invoice.reference,
  currency: invoice.currency,
  issuedOn: "2026-11-20",
  lines: [],
  totals: invoice.totals,
  refund: { account: "stripe_clearing", refundedOn: "2026-11-20" },
};

const contact = must(buildContact({ product: "bid", sourceId: "buyer-1", name: "Test Buyer" }));

const failed = (reason: string): DocumentRecord => ({
  kind: "invoice",
  reference: invoice.reference,
  attempts: 1,
  status: "failed",
  reason,
});

const LOCKED = failed("zoho_books_validation_period_locked");

describe("bookTodayMove", () => {
  it("is offered for a locked-period refusal dated before today", () => {
    expect(bookTodayMove(LOCKED, invoice, TODAY)).toEqual({ from: "2026-11-12", to: TODAY });
  });

  it("is offered once the sender has given up and handed it to a person", () => {
    const escalated: DocumentRecord = {
      ...LOCKED,
      status: "needs_review",
      lookup: "clear",
      issued: null,
      mismatch: null,
      reason: "refused 8 times: zoho_books_validation_period_locked",
    };
    expect(bookTodayMove(escalated, invoice, TODAY)).toEqual({ from: "2026-11-12", to: TODAY });
  });

  it("is not offered for another refusal", () => {
    expect(bookTodayMove(failed("zoho_books_mapping_no_tax_id"), invoice, TODAY)).toBeNull();
  });

  it("is not offered for a document already dated today", () => {
    expect(bookTodayMove(LOCKED, invoice, "2026-11-12")).toBeNull();
  });

  it("is not offered for a queued, parked or held document", () => {
    const pending = newRecord("invoice", invoice.reference);
    const parked = parkedRecord("invoice", invoice.reference, "vat_on_delivery");
    const held: DocumentRecord = {
      ...LOCKED,
      status: "needs_review",
      lookup: "owed",
      settlesAtMs: 1,
      reason: "zoho_books_validation_period_locked",
    };
    for (const record of [pending, parked, held]) {
      expect(bookTodayMove(record, invoice, TODAY)).toBeNull();
    }
  });

  it("is not offered for a contact, which has no date", () => {
    expect(bookTodayMove(LOCKED, contact, TODAY)).toBeNull();
  });
});

describe("bookedOn", () => {
  it("moves an invoice's date and keeps everything else", () => {
    const moved = bookedOn(invoice, TODAY);
    expect(moved).toEqual({ ...invoice, issuedOn: TODAY, dueOn: TODAY });
    expect(moved.reference).toBe(invoice.reference);
  });

  it("keeps a due date that is still ahead", () => {
    const due: AccountingDocument = { ...invoice, dueOn: "2027-02-01" };
    expect(bookedOn(due, TODAY)).toMatchObject({ issuedOn: TODAY, dueOn: "2027-02-01" });
  });

  it("moves a credit note's refund with it, since money cannot go back before its note", () => {
    expect(bookedOn(creditNote, TODAY)).toMatchObject({
      issuedOn: TODAY,
      refund: { account: "stripe_clearing", refundedOn: TODAY },
    });
  });

  it("leaves a contact as it is", () => {
    expect(bookedOn(contact, TODAY)).toBe(contact);
    expect(documentDate(contact)).toBeNull();
  });
});

describe("asBooked", () => {
  it("is the document as made until staff move its date", () => {
    expect(asBooked({ document: invoice })).toBe(invoice);
    const moved = asBooked({ document: invoice, redated: { from: "2026-11-12", to: TODAY } });
    expect(moved).toEqual({ ...invoice, issuedOn: TODAY, dueOn: TODAY });
    expect(invoice.kind === "invoice" && invoice.issuedOn).toBe("2026-11-12");
  });
});
