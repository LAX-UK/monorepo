import {
  type CreditNote,
  type DocumentRecord,
  type Invoice,
  type IssueOutcome,
  type IssuedDocument,
  type TargetMode,
  buildContact,
  buildCreditNoteFor,
  buildInvoice,
  ok,
} from "@auction/accounting-domain";
import { createAdapterHarness } from "@auction/accounting-zoho-books/testing";
import type {
  AccountingDocumentCopy,
  CopyFailure,
  IAccountingDocumentCopies,
  StoredAccountingDocument,
} from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { AccountingInvoiceCopy, accountingCopyKey } from "./accounting-invoice-copy.service.js";

const NOW = new Date("2026-11-13T10:00:00Z");

const unwrap = <T>(r: { ok: true; value: T } | { ok: false; refusal: { code: string } }): T => {
  if (!r.ok) throw new Error(r.refusal.code);
  return r.value;
};
const issuedOf = (outcome: IssueOutcome): IssuedDocument => {
  if (outcome.status !== "issued") throw new Error(`not issued: ${outcome.status}`);
  return outcome;
};

function stored(
  document: Invoice | CreditNote,
  issued: IssuedDocument,
  mode: TargetMode,
): StoredAccountingDocument {
  const record: DocumentRecord = {
    kind: document.kind,
    reference: document.reference,
    attempts: 1,
    status: "issued",
    issued,
  };
  return {
    id: `doc-${document.kind}`,
    product: "bid",
    legalEntity: "london_auction_xchange",
    kind: document.kind,
    reference: document.reference,
    sourceEventRef: "domain_event:1",
    document,
    totals: document.totals,
    provider: "books",
    target: { provider: "books", mode },
    record,
    lastErrorClass: null,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

/** The copies table in memory: one copy per document, nothing due for email. */
class Copies implements IAccountingDocumentCopies {
  readonly copies = new Map<string, AccountingDocumentCopy>();
  constructor(private readonly documents: StoredAccountingDocument[]) {}
  async listUncopied() {
    return { documents: this.documents.filter((d) => !this.copies.has(d.id)), unreadable: [] };
  }
  async record(copy: AccountingDocumentCopy) {
    if (this.copies.has(copy.documentId)) return false;
    this.copies.set(copy.documentId, copy);
    return true;
  }
  async recordFailure(): Promise<CopyFailure> {
    return { attempts: 1, nextAttemptAt: new Date(0), gaveUp: false };
  }
  async listGivenUp() {
    return [];
  }
  async listEmailDue() {
    return { due: [], unreadable: [] };
  }
  async markEmailQueued() {
    return false;
  }
  async markEmailSkipped() {
    return false;
  }
}

describe("LAX's copy of what the Books adapter issued", () => {
  it("is stored for an issued invoice and for an issued credit note", async () => {
    const books = await createAdapterHarness();
    const buyer = unwrap(
      buildContact({ product: "bid", sourceId: "buyer-1", name: "Buyer", email: null }),
    );
    issuedOf(await books.ports.contacts.upsertContact(buyer));
    const invoice = unwrap(
      buildInvoice({
        product: "bid",
        sourceId: "copy-inv",
        contactReference: buyer.reference,
        issuedOn: "2026-11-12",
        dueOn: "2026-11-26",
        lines: [
          {
            description: "Hammer price",
            quantity: 1,
            unitNetPence: 120_000,
            treatment: "margin_scheme",
            role: "goods",
          },
        ],
      }),
    );
    const invoiceIssued = issuedOf(await books.ports.invoices.issueInvoice(invoice));
    const note = unwrap(
      buildCreditNoteFor(invoice, {
        sourceId: "copy-cn",
        issuedOn: "2026-11-13",
        buckets: {
          paidGoodsPence: invoice.totals.grossPence,
          paidDeliveryPence: 0,
          refundedGoodsPence: 0,
          refundedDeliveryPence: 0,
        },
        request: { goodsPence: 6_000, deliveryPence: 0 },
        priorCredits: [],
      }),
    );
    const noteIssued = issuedOf(await books.ports.creditNotes.issueCreditNote(note));

    const documents = [
      stored(invoice, invoiceIssued, "test_org"),
      stored(note, noteIssued, "test_org"),
    ];
    const copies = new Copies(documents);
    const putObject = vi.fn(async () => ({ url: "unused" }));
    const service = new AccountingInvoiceCopy({
      copies,
      settings: {
        read: async () =>
          ok({
            bid: { xero: "off", books: "test_org" },
            shop: { xero: "off", books: "off" },
            lax_art: { xero: "off", books: "off" },
          }),
      },
      pdfsByMode: { test_org: books.ports.pdfs },
      storage: { putObject },
      emailFacts: { forInvoice: async () => null },
      shopEmailFacts: { forOrder: async () => null },
      email: { enqueue: vi.fn() },
      webBaseUrl: "https://lax.bid/",
      shopStorefrontUrl: undefined,
      now: () => NOW,
      log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    });

    expect(await service.tick()).toEqual({ stored: 2, emailed: 0 });
    for (const document of documents) {
      expect(putObject).toHaveBeenCalledWith(
        accountingCopyKey(document),
        expect.any(Buffer),
        "application/pdf",
      );
      const copy = copies.copies.get(document.id);
      expect(copy).toMatchObject({ rehearsal: false });
      expect(copy?.byteSize).toBeGreaterThan(0);
      expect(copy?.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
    // Stored once: nothing is fetched again.
    expect(await service.tick()).toEqual({ stored: 0, emailed: 0 });
  });
});
