import { type DocumentRecord, type Mode, ok, refuse } from "@auction/accounting-domain";
import type { BidInvoiceBooksDocument } from "@auction/persistence/interfaces";
import { describe, expect, it } from "vitest";
import { BooksBuyerInvoiceCopies } from "./buyer-invoice-copies.js";

const RAISED = new Date("2026-11-12T14:05:00Z");
const DOC = "dddddddd-0000-4000-8000-000000000001";

const issued = (number: string): DocumentRecord => ({
  kind: "invoice",
  reference: "LAX-BID-INV-inv-1",
  attempts: 1,
  status: "issued",
  issued: { number, providerId: number, pdfRef: null },
});

function doc(over: Partial<BidInvoiceBooksDocument> = {}): BidInvoiceBooksDocument {
  return {
    documentId: DOC,
    reference: "LAX-BID-INV-inv-1",
    targetMode: "live",
    record: issued("LAX-INV-000123"),
    grossPence: 150_000,
    issuedAt: new Date("2026-11-12T14:20:00Z"),
    copy: { storageKey: "accounting/london_auction_xchange/doc.pdf", rehearsal: false },
    ...over,
  };
}

function setUp(opts: {
  mode?: Mode;
  invoices?: BidInvoiceBooksDocument[];
  voidedAt?: Date | null;
  unreadable?: boolean;
  settingsUnreadable?: boolean;
}) {
  const reads: string[] = [];
  const copies = new BooksBuyerInvoiceCopies({
    settings: {
      read: async () =>
        opts.settingsUnreadable
          ? refuse("bad_mode", "broken")
          : ok({
              bid: { xero: "off", books: opts.mode ?? "live" },
              shop: { xero: "off", books: "off" },
              lax_art: { xero: "off", books: "off" },
            }),
    },
    books: {
      read: async (invoiceId: string) => {
        reads.push(invoiceId);
        if (opts.unreadable) return refuse("bad_stored_document", "broken");
        return ok({
          invoice: {
            id: invoiceId,
            raisedAt: RAISED,
            voidedAt: opts.voidedAt ?? null,
            totalPence: 150_000,
          },
          invoices: opts.invoices ?? [],
          creditNotes: [],
          paidWith: null,
        });
      },
    },
    now: () => new Date(RAISED.getTime() + 5 * 60_000),
  });
  return { copies, reads };
}

const payments = [{ id: "pay-1", invoiceId: "inv-1" }];

describe("BooksBuyerInvoiceCopies", () => {
  it("gives the number and document of an invoice issued live with LAX's copy stored", async () => {
    const { copies } = setUp({ invoices: [doc()] });
    const out = await copies.forPayments(payments);
    expect(out.get("pay-1")).toEqual({ number: "LAX-INV-000123", documentId: DOC });
  });

  it("gives nothing before the copy is stored (the honest not-yet state)", async () => {
    const { copies } = setUp({ invoices: [doc({ copy: null })] });
    expect((await copies.forPayments(payments)).size).toBe(0);
  });

  it("gives nothing for a rehearsal's copy", async () => {
    const { copies } = setUp({
      invoices: [doc({ copy: { storageKey: "accounting/x.pdf", rehearsal: true } })],
    });
    expect((await copies.forPayments(payments)).size).toBe(0);
  });

  it("gives nothing for a cancelled invoice", async () => {
    const { copies } = setUp({ invoices: [doc()], voidedAt: new Date("2026-11-13T10:00:00Z") });
    expect((await copies.forPayments(payments)).size).toBe(0);
  });

  it("gives nothing and reads nothing while Bid is not aimed at Books live", async () => {
    for (const mode of ["off", "dry_run", "test_org"] as const) {
      const { copies, reads } = setUp({
        mode,
        invoices: [doc({ targetMode: mode === "off" ? "dry_run" : mode })],
      });
      expect((await copies.forPayments(payments)).size).toBe(0);
      expect(reads).toEqual([]);
    }
  });

  it("gives nothing when the records or the switch cannot be read", async () => {
    expect((await setUp({ unreadable: true }).copies.forPayments(payments)).size).toBe(0);
    expect((await setUp({ settingsUnreadable: true }).copies.forPayments(payments)).size).toBe(0);
  });

  it("reads each invoice once and skips payments with no invoice", async () => {
    const { copies, reads } = setUp({ invoices: [doc()] });
    const out = await copies.forPayments([
      { id: "pay-1", invoiceId: "inv-1" },
      { id: "pay-2", invoiceId: "inv-1" },
      { id: "pay-3", invoiceId: null },
      { id: "pay-4" },
    ]);
    expect(reads).toEqual(["inv-1"]);
    expect([...out.keys()].sort()).toEqual(["pay-1", "pay-2"]);
  });
});
