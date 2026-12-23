import type { BuyerInvoiceFacts, IBuyerInvoiceReader } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { BooksBuyerInvoiceCopies } from "./buyer-invoice-copies.js";

const books: BuyerInvoiceFacts = { kind: "books", number: "LAX-INV-000123", documentId: "doc-1" };
const lax: BuyerInvoiceFacts = { kind: "lax", number: "INV-77", documentId: null };

function setUp(facts: Record<string, BuyerInvoiceFacts> | Error) {
  const readMany = vi.fn(async (_ids: readonly string[]) => {
    if (facts instanceof Error) throw facts;
    return new Map(Object.entries(facts));
  });
  const report = vi.fn();
  const copies = new BooksBuyerInvoiceCopies({
    invoices: { readMany } satisfies IBuyerInvoiceReader,
    errorReporter: { report },
  });
  return { copies, readMany, report };
}

describe("BooksBuyerInvoiceCopies", () => {
  it("reads every invoice in one batch and maps them back to their payments", async () => {
    const { copies, readMany } = setUp({ "inv-1": books, "inv-2": lax });
    const out = await copies.forPayments([
      { id: "pay-1", invoiceId: "inv-1" },
      { id: "pay-2", invoiceId: "inv-2" },
      { id: "pay-3", invoiceId: "inv-3" },
      { id: "pay-4", invoiceId: null },
      { id: "pay-5" },
    ]);
    expect(readMany).toHaveBeenCalledTimes(1);
    expect(readMany).toHaveBeenCalledWith(["inv-1", "inv-2", "inv-3"]);
    expect(out.get("pay-1")).toEqual(books);
    expect(out.get("pay-2")).toEqual(lax);
    expect(out.has("pay-3")).toBe(false);
    expect(out.has("pay-4")).toBe(false);
  });

  it("reads nothing when no payment has an invoice", async () => {
    const { copies, readMany } = setUp({});
    expect((await copies.forPayments([{ id: "pay-1", invoiceId: null }])).size).toBe(0);
    expect(readMany).not.toHaveBeenCalled();
  });

  it("reports an unreadable record and leaves the rows without an invoice", async () => {
    const boom = new Error("db down");
    const { copies, report } = setUp(boom);
    const out = await copies.forPayments([{ id: "pay-1", invoiceId: "inv-1" }]);
    expect(out.size).toBe(0);
    expect(report).toHaveBeenCalledTimes(1);
    expect(report.mock.calls[0]?.[0]).toMatchObject({
      code: "buyer_invoice_copies_unreadable",
      severity: "error",
      cause: boom,
    });
  });
});
