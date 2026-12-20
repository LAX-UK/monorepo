import {
  DEFAULT_COPY_RETRY_SCHEDULE,
  type DocumentPdfPort,
  type DocumentRecord,
  type Invoice,
  type TargetMode,
  copyRetryDelayMs,
  copyRetryExhausted,
  ok,
  projectBidInvoiceRaised,
} from "@auction/accounting-domain";
import type {
  AccountingDocumentCopy,
  BidInvoiceEmailFacts,
  CopyFailure,
  GivenUpCopy,
  IAccountingDocumentCopies,
  InvoiceEmailDue,
  InvoiceEmailDueList,
  InvoiceEmailSkipReason,
  StoredAccountingDocument,
} from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { AccountingInvoiceCopy, accountingCopyKey } from "./accounting-invoice-copy.service.js";

const INVOICE_ID = "0b6a4f8e-3c41-4c55-9d7e-1f0e2a3b4c5d";
const NOW = new Date("2026-11-12T15:00:00Z");
const PDF = new TextEncoder().encode("%PDF-1.4\n%%EOF\n");

function invoice(): Invoice {
  const projected = projectBidInvoiceRaised({
    invoiceId: INVOICE_ID,
    buyer: { legalEntityId: "5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f", name: "Maya", email: null },
    raisedOn: "2026-11-12",
    dueOn: "2026-11-26",
    lines: [{ kind: "hammer", label: "Hammer price", amountPence: 154_320 }],
  });
  if (!projected.ok) throw new Error(projected.refusal.code);
  return projected.value.documents[1] as Invoice;
}

function issuedDocument(
  mode: TargetMode,
  number = "INV-000123",
  id = `doc-${mode}`,
): StoredAccountingDocument {
  const document = invoice();
  const record: DocumentRecord = {
    kind: "invoice",
    reference: document.reference,
    attempts: 1,
    status: "issued",
    issued: { number, providerId: `p-${mode}`, pdfRef: "/invoices/1" },
  };
  return {
    id,
    product: "bid",
    legalEntity: "london_auction_xchange",
    kind: "invoice",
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

type MemoryCopy = AccountingDocumentCopy & {
  emailOutboxId?: string;
  emailSkipped?: InvoiceEmailSkipReason;
};

/**
 * The copies table in memory, with the same rules: one copy per document, its email settled once
 * (queued or skipped), only live invoices listed as due, oldest stored first, `limit` at a time.
 * A document's invoice id is `invoice-<document id>`; a document numbered "" does not read back.
 */
class Copies implements IAccountingDocumentCopies {
  readonly copies = new Map<string, MemoryCopy>();
  /** Failed fetches, as the attempt table keeps them (same back-off and cap as the real one). */
  readonly failures = new Map<
    string,
    { attempts: number; nextAttemptAt: Date; gaveUpAt: Date | null; reason: string }
  >();
  constructor(
    private readonly documents: StoredAccountingDocument[],
    /** A store that (wrongly) lists every mode as due, to test the service's own guard. */
    private readonly listsEveryMode = false,
    private readonly now: () => Date = () => NOW,
  ) {}
  async listUncopied(modes: readonly TargetMode[]) {
    return {
      documents: this.documents.filter((d) => {
        const failure = this.failures.get(d.id);
        const waiting = failure && (failure.gaveUpAt || failure.nextAttemptAt > this.now());
        return d.target && modes.includes(d.target.mode) && !this.copies.has(d.id) && !waiting;
      }),
      unreadable: [],
    };
  }
  async recordFailure(documentId: string, reason: string, at: Date): Promise<CopyFailure> {
    const attempts = (this.failures.get(documentId)?.attempts ?? 0) + 1;
    const nextAttemptAt = new Date(at.getTime() + copyRetryDelayMs(attempts));
    const gaveUp = copyRetryExhausted(attempts);
    this.failures.set(documentId, {
      attempts,
      nextAttemptAt,
      gaveUpAt: gaveUp ? at : null,
      reason,
    });
    return { attempts, nextAttemptAt, gaveUp };
  }
  async listGivenUp(): Promise<readonly GivenUpCopy[]> {
    return [...this.failures.entries()].flatMap(([documentId, f]) =>
      f.gaveUpAt
        ? [{ documentId, attempts: f.attempts, gaveUpAt: f.gaveUpAt, lastReason: f.reason }]
        : [],
    );
  }
  async record(copy: AccountingDocumentCopy) {
    if (this.copies.has(copy.documentId)) return false;
    this.copies.set(copy.documentId, copy);
    return true;
  }
  async listEmailDue(limit: number): Promise<InvoiceEmailDueList> {
    const listed = this.documents
      .filter((d) => {
        const copy = this.copies.get(d.id);
        return (
          copy &&
          !copy.rehearsal &&
          !copy.emailOutboxId &&
          !copy.emailSkipped &&
          (this.listsEveryMode || d.target?.mode === "live")
        );
      })
      .slice(0, limit);
    const due: InvoiceEmailDue[] = [];
    const unreadable: string[] = [];
    for (const d of listed) {
      const number = d.record.status === "issued" ? d.record.issued.number : "";
      if (!number) {
        unreadable.push(d.id);
        continue;
      }
      due.push({
        documentId: d.id,
        product: "bid",
        invoiceId: `invoice-${d.id}`,
        number,
        grossPence: d.totals.grossPence,
        storageKey: this.copies.get(d.id)?.storageKey ?? "",
      });
    }
    return { due, unreadable };
  }
  async markEmailQueued(documentId: string, outboxId: string) {
    const copy = this.copies.get(documentId);
    if (!copy || copy.emailOutboxId || copy.emailSkipped) return false;
    this.copies.set(documentId, { ...copy, emailOutboxId: outboxId });
    return true;
  }
  async markEmailSkipped(documentId: string, reason: InvoiceEmailSkipReason) {
    const copy = this.copies.get(documentId);
    if (!copy || copy.emailOutboxId || copy.emailSkipped) return false;
    this.copies.set(documentId, { ...copy, emailSkipped: reason });
    return true;
  }
}

const facts: BidInvoiceEmailFacts = {
  invoiceId: INVOICE_ID,
  lotId: "7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
  lotTitle: "Lot 12 · Harbour at dusk",
  totalPence: 154_320,
  paidAt: new Date("2026-11-12T14:05:00Z"),
  dueAt: new Date("2026-11-26T23:59:59Z"),
  cancelled: false,
  payer: { userId: "user-1", email: "maya@example.test", name: "Maya" },
  billingEmail: "accounts@example.test",
  buyerLegalEntityId: "5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f",
};

function setUp(
  mode: TargetMode,
  pdf: Partial<Record<TargetMode, DocumentPdfPort>> = {},
  documents = [issuedDocument(mode)],
  opts: {
    factsFor?: (invoiceId: string) => BidInvoiceEmailFacts | null;
    batch?: number;
    enqueueFails?: boolean;
    listsEveryMode?: boolean;
    alerts?: { raise: (alert: { message: string }, details: Record<string, unknown>) => void };
  } = {},
) {
  const clock = { now: NOW };
  const copies = new Copies(documents, opts.listsEveryMode, () => clock.now);
  const putObject = vi.fn(async () => ({ url: "unused" }));
  let n = 0;
  const enqueue = vi.fn(async () => {
    if (opts.enqueueFails) throw new Error("outbox down");
    return { outboxId: `outbox-${++n}` };
  });
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const fetched = (rehearsal: boolean): DocumentPdfPort => ({
    fetchPdf: vi.fn(async () => ({
      status: "fetched" as const,
      bytes: PDF,
      contentType: "application/pdf" as const,
      rehearsal,
    })),
  });
  const service = new AccountingInvoiceCopy({
    copies,
    settings: {
      read: async () =>
        ok({
          bid: { xero: "off", books: mode },
          shop: { xero: "off", books: "off" },
          lax_art: { xero: "off", books: "off" },
        }),
    },
    pdfsByMode: { [mode]: fetched(mode === "dry_run"), ...pdf },
    storage: { putObject },
    emailFacts: { forInvoice: async (invoiceId) => (opts.factsFor ?? (() => facts))(invoiceId) },
    shopEmailFacts: { forOrder: async () => null },
    email: { enqueue },
    webBaseUrl: "https://lax.bid/",
    shopStorefrontUrl: "https://shop.example.test",
    now: () => clock.now,
    log,
    ...(opts.alerts ? { alerts: opts.alerts } : {}),
    ...(opts.batch ? { batch: opts.batch } : {}),
  });
  return { service, copies, putObject, enqueue, log, clock };
}

describe("AccountingInvoiceCopy", () => {
  it("keeps a rehearsed invoice's stand-in page and emails no one in dry run", async () => {
    const { service, copies, putObject, enqueue } = setUp("dry_run");
    expect(await service.tick()).toEqual({ stored: 1, emailed: 0 });
    const document = issuedDocument("dry_run");
    expect(putObject).toHaveBeenCalledWith(
      accountingCopyKey(document),
      Buffer.from(PDF),
      "application/pdf",
    );
    expect(copies.copies.get(document.id)).toMatchObject({
      storageKey: "accounting/london_auction_xchange/doc-dry_run.pdf",
      byteSize: PDF.length,
      rehearsal: true,
    });
    expect(copies.copies.get(document.id)?.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("stores the Books PDF and emails the payer and the billing inbox once (live)", async () => {
    const { service, enqueue } = setUp("live");
    expect(await service.tick()).toEqual({ stored: 1, emailed: 1 });
    expect(enqueue).toHaveBeenCalledTimes(2);
    expect(enqueue).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        template: "bid-invoice-issued",
        to: "maya@example.test",
        userId: "user-1",
        idempotencyKey: "bid-invoice-issued:doc-live",
        vars: expect.objectContaining({
          invoiceNumber: "INV-000123",
          total: "£1,543.20",
          settlement: { kind: "paid", on: "Thu 12 Nov, 14:05 GMT" },
          purchaseUrl: "https://lax.bid/purchases/7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
          storedAttachment: expect.objectContaining({
            storageKey: "accounting/london_auction_xchange/doc-live.pdf",
          }),
        }),
      }),
    );
    expect(enqueue).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ to: "accounts@example.test", recipientResolution: "snapshot" }),
    );
    // Once: the next tick finds nothing to store and nothing to send.
    expect(await service.tick()).toEqual({ stored: 0, emailed: 0 });
    expect(enqueue).toHaveBeenCalledTimes(2);
  });

  it("treats the test organisation like a dry run: keeps the copy, emails no one", async () => {
    // Its documents are not tax invoices; no buyer is ever sent one.
    const { service, copies, enqueue } = setUp("test_org");
    expect(await service.tick()).toEqual({ stored: 1, emailed: 0 });
    expect(await service.tick()).toEqual({ stored: 0, emailed: 0 });
    expect(copies.copies.get("doc-test_org")).toMatchObject({ rehearsal: false });
    expect(enqueue).not.toHaveBeenCalled();
    // The service refuses on its own too, even if the store listed the copy as due.
    const listed = setUp("test_org", {}, undefined, { listsEveryMode: true });
    expect(await listed.service.tick()).toEqual({ stored: 1, emailed: 0 });
    expect(listed.enqueue).not.toHaveBeenCalled();
  });

  it("settles a cancelled invoice at the head of the list, so the one behind it is emailed", async () => {
    const cancelled = issuedDocument("live", "INV-000001", "doc-a");
    const valid = issuedDocument("live", "INV-000002", "doc-b");
    const { service, copies, enqueue, log } = setUp("live", {}, [cancelled, valid], {
      batch: 1,
      factsFor: (invoiceId) => ({ ...facts, invoiceId, cancelled: invoiceId === "invoice-doc-a" }),
    });
    // Both copies are stored; emails go one at a time: the cancelled one first, settled as
    // skipped for good.
    expect(await service.tick()).toEqual({ stored: 2, emailed: 0 });
    expect(copies.copies.get("doc-a")?.emailSkipped).toBe("invoice_cancelled");
    expect(log.warn).toHaveBeenCalledWith(
      { documentId: "doc-a", reason: "invoice_cancelled" },
      "accounting_invoice_email_skipped",
    );
    expect(await service.tick()).toEqual({ stored: 0, emailed: 1 });
    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: "bid-invoice-issued:doc-b" }),
    );
    expect(enqueue).not.toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: "bid-invoice-issued:doc-a" }),
    );
    expect(copies.copies.get("doc-b")?.emailOutboxId).toBe("outbox-1");
  });

  it("settles every kind of copy it will never email, and keeps one that only failed", async () => {
    const missing = issuedDocument("live", "INV-000001", "doc-missing");
    const nobody = issuedDocument("live", "INV-000002", "doc-nobody");
    const unreadable = issuedDocument("live", "", "doc-unreadable");
    const { service, copies, enqueue } = setUp("live", {}, [missing, nobody, unreadable], {
      factsFor: (invoiceId) =>
        invoiceId === "invoice-doc-missing"
          ? null
          : { ...facts, invoiceId, payer: null, billingEmail: null },
    });
    await service.tick();
    expect(copies.copies.get("doc-missing")?.emailSkipped).toBe("invoice_missing");
    expect(copies.copies.get("doc-nobody")?.emailSkipped).toBe("no_recipient");
    expect(copies.copies.get("doc-unreadable")?.emailSkipped).toBe("unreadable_document");
    expect(enqueue).not.toHaveBeenCalled();

    // An outbox error is not final: the copy stays due and is tried again.
    const failing = setUp("live", {}, undefined, { enqueueFails: true });
    await failing.service.tick();
    await failing.service.tick();
    expect(failing.enqueue).toHaveBeenCalledTimes(2);
    expect(failing.copies.copies.get("doc-live")).not.toHaveProperty("emailSkipped");
    expect(failing.copies.copies.get("doc-live")?.emailOutboxId).toBeUndefined();
  });

  it("sends a former member nothing: only the billing inbox is emailed", async () => {
    // The facts name no payer when the member who paid has left or no longer pays.
    const { service, copies, enqueue } = setUp("live", {}, undefined, {
      factsFor: (invoiceId) => ({ ...facts, invoiceId, payer: null }),
    });
    expect(await service.tick()).toEqual({ stored: 1, emailed: 1 });
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "accounts@example.test",
        recipientResolution: "snapshot",
        idempotencyKey: `bid-invoice-issued-billing:${facts.buyerLegalEntityId}:doc-live`,
      }),
    );
    expect(enqueue).not.toHaveBeenCalledWith(expect.objectContaining({ userId: "user-1" }));
    expect(copies.copies.get("doc-live")?.emailOutboxId).toBe("outbox-1");
  });

  it("never keeps a rehearsal page as a test or live invoice's copy", async () => {
    const rehearsalOnly: DocumentPdfPort = {
      fetchPdf: async () => ({
        status: "fetched",
        bytes: PDF,
        contentType: "application/pdf",
        rehearsal: true,
      }),
    };
    const { service, putObject, enqueue } = setUp("live", { live: rehearsalOnly });
    expect(await service.tick()).toEqual({ stored: 0, emailed: 0 });
    expect(putObject).not.toHaveBeenCalled();
    expect(enqueue).not.toHaveBeenCalled();
  });

  describe("a PDF that cannot be fetched", () => {
    const unavailable = (): DocumentPdfPort => ({
      fetchPdf: vi.fn(async () => ({
        status: "unavailable" as const,
        reason: "zoho_books_pdf_not_available",
      })),
    });

    it("stores nothing, and is not asked for again until its back-off has passed", async () => {
      const port = unavailable();
      const { service, putObject, clock } = setUp("test_org", { test_org: port });
      await service.tick();
      await service.tick();
      await service.tick();
      expect(port.fetchPdf).toHaveBeenCalledTimes(1);
      // The wait doubles each time: 30 s, then 60 s, then 120 s.
      clock.now = new Date(NOW.getTime() + copyRetryDelayMs(1));
      await service.tick();
      expect(port.fetchPdf).toHaveBeenCalledTimes(2);
      clock.now = new Date(clock.now.getTime() + copyRetryDelayMs(2) - 1);
      await service.tick();
      expect(port.fetchPdf).toHaveBeenCalledTimes(2);
      clock.now = new Date(clock.now.getTime() + 1);
      await service.tick();
      expect(port.fetchPdf).toHaveBeenCalledTimes(3);
      expect(putObject).not.toHaveBeenCalled();
    });

    it("stops asking after the cap, and says so every tick until someone acts", async () => {
      const port = unavailable();
      const raise = vi.fn();
      const { service, copies, clock, log } = setUp("test_org", { test_org: port }, undefined, {
        alerts: { raise },
      });
      for (let attempt = 0; attempt < DEFAULT_COPY_RETRY_SCHEDULE.maxAttempts + 5; attempt += 1) {
        await service.tick();
        clock.now = new Date(clock.now.getTime() + 24 * 60 * 60 * 1000);
      }
      expect(port.fetchPdf).toHaveBeenCalledTimes(DEFAULT_COPY_RETRY_SCHEDULE.maxAttempts);
      const failure = copies.failures.get("doc-test_org");
      expect(failure?.attempts).toBe(DEFAULT_COPY_RETRY_SCHEDULE.maxAttempts);
      expect(failure?.gaveUpAt).not.toBeNull();
      expect(log.error).toHaveBeenCalledWith(
        expect.objectContaining({ documentId: "doc-test_org" }),
        "accounting_copy_given_up",
      );
      // Raised on each tick from the one that gave up, naming the document.
      expect(raise).toHaveBeenCalledTimes(6);
      expect(raise).toHaveBeenLastCalledWith(
        expect.objectContaining({ message: "accounting_copy_given_up" }),
        expect.objectContaining({ count: 1, documentIds: ["doc-test_org"] }),
      );
    });

    it("does not count a thrown error against the document, and ends the tick's fetching", async () => {
      const port: DocumentPdfPort = {
        fetchPdf: vi.fn(async () => {
          throw new TypeError("secret text");
        }),
      };
      const documents = [
        issuedDocument("test_org", "INV-1", "doc-a"),
        issuedDocument("test_org", "INV-2", "doc-b"),
      ];
      const { service, copies } = setUp("test_org", { test_org: port }, documents);
      await service.tick();
      expect(port.fetchPdf).toHaveBeenCalledTimes(1);
      expect(copies.failures.size).toBe(0);
    });

    it("does not count a transport, auth, server or rate-limit failure, and ends the tick", async () => {
      const port: DocumentPdfPort = {
        fetchPdf: vi.fn(async () => ({
          status: "unavailable" as const,
          reason: "zoho_books_network_timeout",
          transient: true as const,
        })),
      };
      const documents = [
        issuedDocument("test_org", "INV-1", "doc-a"),
        issuedDocument("test_org", "INV-2", "doc-b"),
      ];
      const { service, copies } = setUp("test_org", { test_org: port }, documents);
      for (let tick = 0; tick < DEFAULT_COPY_RETRY_SCHEDULE.maxAttempts + 3; tick += 1) {
        await service.tick();
      }
      expect(port.fetchPdf).toHaveBeenCalledTimes(DEFAULT_COPY_RETRY_SCHEDULE.maxAttempts + 3);
      expect(copies.failures.size).toBe(0);
    });

    it("counts a document whose entity disagrees with its product, and still stores the next", async () => {
      const port: DocumentPdfPort = {
        fetchPdf: vi.fn(async (_doc, issued) =>
          issued.providerId === "p-test_org"
            ? { status: "unavailable" as const, reason: "zoho_books_entity_mismatch" }
            : {
                status: "fetched" as const,
                bytes: PDF,
                contentType: "application/pdf" as const,
                rehearsal: false,
              },
        ),
      };
      const other = issuedDocument("test_org", "INV-2", "doc-b");
      const documents = [
        issuedDocument("test_org", "INV-1", "doc-a"),
        other.record.status === "issued"
          ? {
              ...other,
              record: { ...other.record, issued: { ...other.record.issued, providerId: "other" } },
            }
          : other,
      ];
      const { service, copies, putObject } = setUp("test_org", { test_org: port }, documents);
      expect(await service.tick()).toEqual({ stored: 1, emailed: 0 });
      expect(port.fetchPdf).toHaveBeenCalledTimes(2);
      expect(copies.failures.get("doc-a")?.attempts).toBe(1);
      expect(copies.failures.get("doc-a")?.reason).toBe("zoho_books_entity_mismatch");
      expect(putObject).toHaveBeenCalledTimes(1);
    });

    it("does not count a spent PDF budget against the document, and stops fetching for the tick", async () => {
      const port: DocumentPdfPort = {
        fetchPdf: vi.fn(async () => ({ status: "budget_spent" as const })),
      };
      const documents = [
        issuedDocument("test_org", "INV-1", "doc-a"),
        issuedDocument("test_org", "INV-2", "doc-b"),
      ];
      const { service, copies } = setUp("test_org", { test_org: port }, documents);
      expect(await service.tick()).toEqual({ stored: 0, emailed: 0 });
      expect(port.fetchPdf).toHaveBeenCalledTimes(1);
      expect(copies.failures.size).toBe(0);
    });

    it("keeps trying the next document while one is backed off", async () => {
      const calls: string[] = [];
      const port: DocumentPdfPort = {
        fetchPdf: vi.fn(async (_doc, issued) => {
          calls.push(issued.providerId);
          return issued.providerId === "p-test_org"
            ? { status: "unavailable" as const, reason: "zoho_books_not_found_not_found" }
            : {
                status: "fetched" as const,
                bytes: PDF,
                contentType: "application/pdf" as const,
                rehearsal: false,
              };
        }),
      };
      const other = issuedDocument("test_org", "INV-2", "doc-b");
      const documents = [
        issuedDocument("test_org", "INV-1", "doc-a"),
        other.record.status === "issued"
          ? {
              ...other,
              record: { ...other.record, issued: { ...other.record.issued, providerId: "other" } },
            }
          : other,
      ];
      const { service } = setUp("test_org", { test_org: port }, documents);
      expect(await service.tick()).toEqual({ stored: 1, emailed: 0 });
      expect(await service.tick()).toEqual({ stored: 0, emailed: 0 });
      expect(calls).toEqual(["p-test_org", "other"]);
    });
  });
});
