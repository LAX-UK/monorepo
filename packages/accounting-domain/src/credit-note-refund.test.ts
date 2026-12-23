import { describe, expect, it } from "vitest";
import { planBankCreditNoteRefund } from "./credit-note-refund.js";
import type { AccountingDocument, CreditNote } from "./document.js";

const note = {
  kind: "credit_note",
  product: "bid",
  entity: "london_auction_xchange",
  reference: "LAX-BID-CN-dft-1",
  contactReference: "LAX-BID-CON-1",
  issuedOn: "2026-11-13",
  totals: { grossPence: 6_000 },
} as unknown as CreditNote;

describe("planBankCreditNoteRefund", () => {
  it("plans part of the credit note from the bank, keyed by its reference", () => {
    expect(
      planBankCreditNoteRefund({ creditNote: note, amountPence: 2_500, paidOn: "2026-11-20" }),
    ).toEqual({
      ok: true,
      value: {
        product: "bid",
        entity: "london_auction_xchange",
        creditNoteReference: "LAX-BID-CN-dft-1",
        contactReference: "LAX-BID-CON-1",
        amountPence: 2_500,
        refundedOn: "2026-11-20",
        account: "bank",
      },
    });
  });

  it("allows exactly the gross and a payment on the credit note's own day", () => {
    expect(
      planBankCreditNoteRefund({ creditNote: note, amountPence: 6_000, paidOn: "2026-11-13" }).ok,
    ).toBe(true);
  });

  it.each([
    ["nothing", 0, "2026-11-20", "bad_amount"],
    ["a negative amount", -1, "2026-11-20", "bad_amount"],
    ["part of a penny", 10.5, "2026-11-20", "bad_amount"],
    ["more than the gross", 6_001, "2026-11-20", "more_than_gross"],
    ["a day before the credit note", 100, "2026-11-12", "bad_date"],
    ["a day that does not exist", 100, "2026-02-30", "bad_date"],
  ])("refuses %s", (_name, amountPence, paidOn, code) => {
    const out = planBankCreditNoteRefund({ creditNote: note, amountPence, paidOn });
    expect(out).toMatchObject({ ok: false, refusal: { code } });
  });

  it("refuses anything but a credit note", () => {
    const invoice = { ...note, kind: "invoice" } as unknown as AccountingDocument;
    expect(
      planBankCreditNoteRefund({ creditNote: invoice, amountPence: 100, paidOn: "2026-11-20" }),
    ).toMatchObject({ ok: false, refusal: { code: "not_a_credit_note" } });
  });
});
