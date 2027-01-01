import { createHash } from "node:crypto";
import {
  type DocumentPdfPort,
  type PdfOutcome,
  type TargetMode,
  asBooked,
  booksTargetMode,
  legalEntityFor,
  shopOriginalSaleIdOf,
} from "@auction/accounting-domain";
import type { IEmailService } from "@auction/email";
import type {
  IAccountingDocumentCopies,
  IAccountingSourceSettingReader,
  IBidInvoiceEmailFactsReader,
  IShopInvoiceEmailFactsReader,
  InvoiceEmailDue,
  InvoiceEmailProduct,
  InvoiceEmailSkipReason,
  StoredAccountingDocument,
} from "@auction/persistence/interfaces";
import { ACCOUNTING_ALERTS, type AccountingAlertSink } from "./accounting-alerts.js";
import { composeBidInvoiceEmail } from "./bid-invoice-email.js";
import { composeShopInvoiceEmail, shopStorefrontBase } from "./shop-invoice-email.js";

const DEFAULT_BATCH = 10;
/** How many given-up copies one alert names. */
const GIVEN_UP_LISTED = 10;

/** A lower-case code for an error (its class name), never its message. */
function errorName(error: unknown): string {
  const name = error instanceof Error ? error.name : "unknown";
  return (
    name
      .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "") || "unknown"
  );
}

/** The source id of a Shop outside-UK delivery invoice (`<order>-delivery`), not an order's. */
const DELIVERY_SOURCE = /-delivery$/;

/** Where LAX keeps its copy of a document's PDF: by company and document id, never by a name. */
export function accountingCopyKey(document: Pick<StoredAccountingDocument, "id" | "legalEntity">) {
  return `accounting/${document.legalEntity}/${document.id}.pdf`;
}

export interface AccountingInvoiceCopyLog {
  info(details: Record<string, unknown>, message: string): void;
  warn(details: Record<string, unknown>, message: string): void;
  error(details: Record<string, unknown>, message: string): void;
}

export interface AccountingInvoiceCopyDeps {
  readonly copies: IAccountingDocumentCopies;
  readonly settings: IAccountingSourceSettingReader;
  /** The PDF port of each mode the sender serves (the same adapters it sends through). */
  readonly pdfsByMode: Readonly<Partial<Record<TargetMode, DocumentPdfPort>>>;
  readonly storage: {
    putObject(key: string, body: Buffer, contentType: string): Promise<unknown>;
  };
  readonly emailFacts: IBidInvoiceEmailFactsReader;
  /** The Shop order behind a Shop invoice, and who owns it now. */
  readonly shopEmailFacts: IShopInvoiceEmailFactsReader;
  /** The email outbox (Postmark); only ever given an invoice Books issued for real. */
  readonly email: Pick<IEmailService, "enqueue">;
  /** The Bid site's address, for the link to the purchase. */
  readonly webBaseUrl: string;
  /**
   * The Shop storefront's address, for the link to the order. No default: while it is unset or
   * local, no Shop invoice email is sent (each stays due) and every tick says why.
   */
  readonly shopStorefrontUrl: string | undefined;
  readonly now: () => Date;
  readonly log: AccountingInvoiceCopyLog;
  /**
   * Where `accounting_shop_invoice_email_refused` is raised (Sentry, which pages): Shop invoices
   * issued live are waiting and no buyer can be emailed. Without it the refusal is only logged.
   */
  readonly alerts?: AccountingAlertSink;
  readonly batch?: number;
}

export interface CopyTick {
  readonly stored: number;
  readonly emailed: number;
}

/**
 * After the sender: keeps LAX's own copy of each issued Bid and Shop invoice's PDF, then emails
 * the buyer their invoice with that copy attached, once.
 *
 * - The PDF is fetched through the same adapter the document was sent with (in dry run, a page
 *   that says it is a rehearsal), stored in document storage, and recorded. A fetch that fails is
 *   tried again after a back-off that doubles each time, and not at all after the cap (an alert
 *   names it every tick); nothing is recorded as a copy until the file is stored. A fetch the
 *   day's call budget for PDFs refused counts against nobody and ends the tick's fetching; so
 *   does a failure that is not the document's (transport, auth, server, rate limit, an error
 *   thrown): only a document with no PDF to be had (not found, not an invoice or credit note, not
 *   a PDF) counts toward the cap.
 * - The email goes only for an invoice Books issued `live`: never a rehearsal, and never a test
 *   organisation's invoice, which is not a tax invoice (this service and the query each refuse
 *   both; the table refuses to record a rehearsal as emailed). Each message has an idempotency key
 *   per document, so the outbox holds one however often this runs.
 * - Every listed copy is settled, so none holds a place at the head of the list: it is queued, or
 *   skipped for good (cancelled, nobody to send it to, unreadable) with a warning. Only an error
 *   leaves it due, to try again next tick.
 * - Bid: it goes to the payer while they may still pay (an organisation's current member with a
 *   payer role) and to the account's billing inbox; a former member gets nothing.
 * - Shop: it goes to the order's owner now (the guest, or the account that claimed the order),
 *   while they can be reached; an erased guest or a closed account gets nothing. A merged account
 *   gets nothing either: nothing in LAX follows a merge to the surviving account yet. A refunded
 *   order's invoice still goes (a refund is credited, it does not cancel the invoice). The email's
 *   total is the attached invoice's. While SHOP_STOREFRONT_URL is unset or local, no Shop email
 *   is sent at all.
 */
export class AccountingInvoiceCopy {
  private readonly batch: number;

  constructor(private readonly deps: AccountingInvoiceCopyDeps) {
    this.batch = deps.batch ?? DEFAULT_BATCH;
  }

  async tick(): Promise<CopyTick> {
    const modes = await this.activeModes();
    if (modes.length === 0) return { stored: 0, emailed: 0 };
    const stored = await this.storeCopies(modes);
    // A rehearsal or a test organisation emails no one: only an invoice Books issued live is.
    const emailed = modes.includes("live") ? await this.sendEmails() : 0;
    return { stored, emailed };
  }

  /** The modes Books is aimed at now that this worker has adapters for. */
  private async activeModes(): Promise<TargetMode[]> {
    const config = await this.deps.settings.read();
    if (!config.ok) return [];
    const aimed = new Set(
      Object.values(config.value)
        .map((product) => booksTargetMode(product))
        .filter((mode): mode is TargetMode => mode !== null),
    );
    return (Object.keys(this.deps.pdfsByMode) as TargetMode[]).filter((mode) => aimed.has(mode));
  }

  private async storeCopies(modes: readonly TargetMode[]): Promise<number> {
    const uncopied = await this.deps.copies.listUncopied(modes, this.batch);
    for (const id of uncopied.unreadable) {
      this.deps.log.warn({ documentId: id }, "accounting_copy_unreadable_document");
    }
    let stored = 0;
    for (const document of uncopied.documents) {
      const result = await this.storeCopy(document);
      if (result === "stored") stored += 1;
      // The day's share of Books calls for PDFs is used: ask for no more this tick.
      if (result === "budget_spent" || result === "transient") break;
    }
    await this.raiseGivenUp(modes);
    return stored;
  }

  /**
   * Copies LAX stopped fetching after the cap: raised every tick while any is left (the same way
   * a refused Shop email is), naming the documents, so someone fetches them by hand or resets them.
   */
  private async raiseGivenUp(modes: readonly TargetMode[]): Promise<void> {
    let givenUp: Awaited<ReturnType<IAccountingDocumentCopies["listGivenUp"]>>;
    try {
      givenUp = await this.deps.copies.listGivenUp(modes, GIVEN_UP_LISTED);
    } catch (error) {
      this.deps.log.warn({ err: errorName(error) }, "accounting_copy_given_up_unreadable");
      return;
    }
    if (givenUp.length === 0) return;
    const details = {
      count: givenUp.length,
      documentIds: givenUp.map((copy) => copy.documentId),
      oldestGaveUpAt: givenUp[0]?.gaveUpAt.toISOString(),
      lastReason: givenUp[0]?.lastReason,
      page: "/admin/finance/accounting",
    };
    if (this.deps.alerts) {
      this.deps.alerts.raise(ACCOUNTING_ALERTS.copyGivenUp, details);
    } else {
      this.deps.log.error(details, ACCOUNTING_ALERTS.copyGivenUp.message);
    }
  }

  private async storeCopy(
    document: StoredAccountingDocument,
  ): Promise<"stored" | "not_stored" | "budget_spent" | "transient"> {
    const { record } = document;
    const mode = document.target?.mode;
    const port = mode ? this.deps.pdfsByMode[mode] : undefined;
    if (record.status !== "issued" || !mode || !port) return "not_stored";
    let pdf: PdfOutcome;
    try {
      pdf = await port.fetchPdf(asBooked(document), record.issued);
    } catch (error) {
      pdf = { status: "unavailable", reason: errorName(error), transient: true };
    }
    if (pdf.status === "budget_spent") {
      // Not this document's fault, so it is not counted against it.
      this.deps.log.warn({ documentId: document.id, mode }, "accounting_copy_budget_spent");
      return "budget_spent";
    }
    if (pdf.status === "unavailable" && pdf.transient) {
      // Transport, auth, server, rate limit or a thrown error: nothing about this document, so it
      // is not counted against it and the tick stops asking.
      this.deps.log.warn(
        { documentId: document.id, mode, reason: pdf.reason },
        "accounting_copy_fetch_interrupted",
      );
      return "transient";
    }
    if (pdf.status !== "fetched") {
      this.deps.log.warn(
        { documentId: document.id, mode, reason: pdf.reason },
        "accounting_copy_unavailable",
      );
      await this.noteFailure(document.id, pdf.reason);
      return "not_stored";
    }
    // A stand-in page is never kept as a provider's document for a test or live invoice.
    if (pdf.rehearsal && mode !== "dry_run") {
      this.deps.log.warn({ documentId: document.id, mode }, "accounting_copy_rehearsal_refused");
      return "not_stored";
    }
    const body = Buffer.from(pdf.bytes);
    const key = accountingCopyKey(document);
    await this.deps.storage.putObject(key, body, pdf.contentType);
    const created = await this.deps.copies.record({
      documentId: document.id,
      storageKey: key,
      byteSize: body.length,
      sha256: createHash("sha256").update(body).digest("hex"),
      rehearsal: pdf.rehearsal || mode === "dry_run",
      storedAt: this.deps.now(),
    });
    this.deps.log.info({ documentId: document.id, mode, created }, "accounting_copy_stored");
    return created ? "stored" : "not_stored";
  }

  /** Backs the document off (and, at the cap, stops asking for it); never fails the tick. */
  private async noteFailure(documentId: string, reason: string): Promise<void> {
    try {
      const failure = await this.deps.copies.recordFailure(documentId, reason, this.deps.now());
      if (failure.gaveUp) {
        this.deps.log.error(
          { documentId, attempts: failure.attempts, reason },
          "accounting_copy_given_up",
        );
      }
    } catch (error) {
      this.deps.log.warn(
        { documentId, err: errorName(error) },
        "accounting_copy_failure_unrecorded",
      );
    }
  }

  private async sendEmails(): Promise<number> {
    // The Shop's emails are built only with a storefront address a buyer can open. Without one
    // the Shop is left out of this tick's list: its copies stay due (never settled), and they can
    // never fill the batch ahead of Bid's.
    const shopBase = this.shopBase();
    const products: InvoiceEmailProduct[] = shopBase === null ? ["bid"] : ["bid", "shop"];
    const { due, unreadable } = await this.deps.copies.listEmailDue(this.batch, products);
    for (const documentId of unreadable) {
      await this.skip(documentId, "unreadable_document");
    }
    let emailed = 0;
    for (const copy of due) {
      try {
        if (copy.product === "shop") {
          if (shopBase !== null && (await this.sendShopEmail(copy, shopBase))) emailed += 1;
          continue;
        }
        if (await this.sendBidEmail(copy)) emailed += 1;
      } catch (error) {
        // Tried again next tick; the idempotency key keeps it to one message.
        this.deps.log.warn(
          { documentId: copy.documentId, err: error instanceof Error ? error.name : "unknown" },
          "accounting_invoice_email_failed",
        );
      }
    }
    if (shopBase === null) await this.refuseShopEmails();
    return emailed;
  }

  /**
   * No storefront address: if Shop invoices are waiting for their email, say so as an alert
   * (`accounting_shop_invoice_email_refused`, an error that pages), every tick until it is fixed.
   */
  private async refuseShopEmails(): Promise<void> {
    const waiting = await this.deps.copies.listEmailDue(1, ["shop"]);
    if (waiting.due.length === 0 && waiting.unreadable.length === 0) return;
    const details = {
      reason: this.shopBaseRefusal() ?? "unknown",
      product: "shop",
      legalEntity: legalEntityFor("shop"),
    };
    if (this.deps.alerts) {
      this.deps.alerts.raise(ACCOUNTING_ALERTS.shopInvoiceEmailRefused, details);
    } else {
      this.deps.log.error(details, ACCOUNTING_ALERTS.shopInvoiceEmailRefused.message);
    }
  }

  /** Settles a copy's email as never to be sent, so it leaves the due list; says why. */
  private async skip(documentId: string, reason: InvoiceEmailSkipReason): Promise<void> {
    try {
      await this.deps.copies.markEmailSkipped(documentId, reason, this.deps.now());
      this.deps.log.warn({ documentId, reason }, "accounting_invoice_email_skipped");
    } catch (error) {
      this.deps.log.warn(
        { documentId, reason, err: error instanceof Error ? error.name : "unknown" },
        "accounting_invoice_email_failed",
      );
    }
  }

  /** The storefront address for this tick's Shop emails, or null when it is unusable. */
  private shopBase(): string | null {
    try {
      return shopStorefrontBase(this.deps.shopStorefrontUrl);
    } catch {
      return null;
    }
  }

  /** Why the storefront address is unusable, or null when it is usable. */
  private shopBaseRefusal(): string | null {
    try {
      shopStorefrontBase(this.deps.shopStorefrontUrl);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : "unknown";
    }
  }

  private async sendShopEmail(copy: InvoiceEmailDue, storefrontUrl: string): Promise<boolean> {
    // Only an order's own invoice is emailed here (its source id is the order id); a released
    // outside-UK delivery invoice has no email of its own yet.
    if (DELIVERY_SOURCE.test(copy.invoiceId)) {
      await this.skip(copy.documentId, "not_order_invoice");
      return false;
    }
    // An original sold directly in the Shop (`original-<sale>`) is read from its sale.
    const originalSaleId = shopOriginalSaleIdOf(copy.invoiceId);
    const facts =
      originalSaleId === null
        ? await this.deps.shopEmailFacts.forOrder(copy.invoiceId)
        : ((await this.deps.shopEmailFacts.forOriginalSale?.(originalSaleId)) ?? null);
    if (!facts) {
      await this.skip(copy.documentId, "invoice_missing");
      return false;
    }
    if (facts.cancelled) {
      await this.skip(copy.documentId, "invoice_cancelled");
      return false;
    }
    if (!facts.recipient) {
      // An original's buyer has no order page to find their invoice on: a person must send it.
      if (originalSaleId !== null) {
        this.deps.log.error(
          { documentId: copy.documentId, originalSaleId, product: "shop" },
          "accounting_original_invoice_unsent",
        );
      }
      await this.skip(copy.documentId, "no_recipient");
      return false;
    }
    const now = this.deps.now();
    const queued = await this.deps.email.enqueue({
      template: "shop-invoice-issued",
      to: facts.recipient.email,
      recipientResolution: "snapshot",
      category: "transactional",
      idempotencyKey: `shop-invoice-issued:${copy.documentId}`,
      vars: composeShopInvoiceEmail({
        number: copy.number,
        facts,
        invoiceGrossPence: copy.grossPence,
        storageKey: copy.storageKey,
        storefrontUrl,
        now,
      }),
    });
    await this.deps.copies.markEmailQueued(copy.documentId, queued.outboxId, now);
    this.deps.log.info(
      { documentId: copy.documentId, product: "shop" },
      "accounting_invoice_email_queued",
    );
    return true;
  }

  private async sendBidEmail(copy: InvoiceEmailDue): Promise<boolean> {
    const facts = await this.deps.emailFacts.forInvoice(copy.invoiceId);
    if (!facts) {
      await this.skip(copy.documentId, "invoice_missing");
      return false;
    }
    if (facts.cancelled) {
      await this.skip(copy.documentId, "invoice_cancelled");
      return false;
    }
    const payer = facts.payer;
    // The finance team's billing inbox gets its own copy, unless it is the payer's own address.
    const billing =
      facts.billingEmail &&
      (!payer || facts.billingEmail.toLowerCase() !== payer.email.toLowerCase())
        ? facts.billingEmail
        : null;
    if (!payer && !billing) {
      await this.skip(copy.documentId, "no_recipient");
      return false;
    }
    const now = this.deps.now();
    const base = this.deps.webBaseUrl.replace(/\/$/, "");
    const lotUrl = `${base}/purchases/${encodeURIComponent(facts.lotId)}`;
    const compose = (userName: string | null) =>
      composeBidInvoiceEmail({
        number: copy.number,
        facts,
        storageKey: copy.storageKey,
        purchaseUrl: lotUrl,
        userName,
        now,
      });
    let outboxId: string | null = null;
    if (payer) {
      const queued = await this.deps.email.enqueue({
        template: "bid-invoice-issued",
        to: payer.email,
        userId: payer.userId,
        category: "transactional",
        idempotencyKey: `bid-invoice-issued:${copy.documentId}`,
        vars: compose(payer.name),
      });
      outboxId = queued.outboxId;
    }
    if (billing) {
      const queued = await this.deps.email.enqueue({
        template: "bid-invoice-issued",
        to: billing,
        recipientResolution: "snapshot",
        category: "transactional",
        idempotencyKey: `bid-invoice-issued-billing:${facts.buyerLegalEntityId}:${copy.documentId}`,
        vars: compose(null),
      });
      outboxId ??= queued.outboxId;
    }
    if (outboxId === null) return false;
    await this.deps.copies.markEmailQueued(copy.documentId, outboxId, now);
    this.deps.log.info(
      { documentId: copy.documentId, toPayer: payer !== null, toBilling: billing !== null },
      "accounting_invoice_email_queued",
    );
    return true;
  }
}
