import {
  type PaymentTierLimits,
  billedToName,
  entityRoleCan,
  needsManualReviewGate,
  paymentMethodsFor,
} from "@auction/domain";
import type {
  IBidInvoiceReader,
  IBidMembershipReader,
  ILegalEntityRepository,
  ILotRepository,
} from "@auction/persistence/interfaces";
import type { BillToContext, InvoiceLine } from "@auction/types";
import type { InvoiceAddressingResult } from "../services/invoice-addressing.js";

/**
 * Who the email is for. A payer moves the account's money (the same capability that lets a member
 * download the invoice), so sees the full bill-to and the invoice number. Anyone else on the
 * account is only told about the purchase and sees what the pay plan already shows them.
 */
export type InvoiceViewer = "payer" | "informed";

/** What the payment-due email says about one invoice, as stored; nothing here is recomputed. */
export type PaymentInvoiceDetails = {
  viewer: InvoiceViewer;
  /** The account billed, by name only; the only account detail an informed reader gets. */
  accountName: string;
  /** Payer only. `null` until the invoice document has been issued and given its number. */
  number: string | null;
  totalPence: number;
  dueAt: Date;
  /** Empty when the stored lines do not add up to the total: only the total is then shown. */
  lines: readonly InvoiceLine[];
  lot: { title: string; lotNumber: number | null };
  /** Payer only. */
  billTo: BillToContext | null;
  /** How the total can be paid online, from the same limits the Pay page applies. */
  payWith: { card: boolean; bankTransfer: boolean; checkedFirst: boolean };
};

export type PaymentInvoiceRequest = {
  paymentId: string;
  lotId: string;
  /** The buying account the notice was raised for. */
  buyerLegalEntityId: string | null;
  /** The member being emailed, or `null` for an organisation's billing inbox (a payer copy). */
  recipientUserId: string | null;
};

export type PaymentInvoiceLookup =
  | { kind: "ready"; details: PaymentInvoiceDetails }
  | { kind: "skip"; reason: "voided" | "other_lot" | "other_account" };

export interface IPaymentInvoiceDetails {
  /**
   * The invoice behind a payment-due notice. Throws when the stored invoice or lot is missing:
   * the invoice and its lines are stored with the payment before the notice is staged, so that is
   * a fault to retry, never something to paper over.
   */
  forPayment(request: PaymentInvoiceRequest): Promise<PaymentInvoiceLookup>;
}

/** The payment has no readable invoice or lot; the notice is retried. */
export class PaymentInvoiceUnavailableError extends Error {
  constructor(readonly paymentId: string) {
    super(`No stored invoice or lot for payment ${paymentId}`);
    this.name = "PaymentInvoiceUnavailableError";
  }
}

export const INVOICE_EMAIL_INVOICE_MISSING_EVENT = "invoice_email_invoice_missing";
export const INVOICE_EMAIL_SKIPPED_EVENT = "invoice_email_skipped";
export const INVOICE_EMAIL_LINES_MISMATCH_EVENT = "invoice_email_lines_mismatch";

export type PaymentInvoiceDetailsDeps = {
  invoices: Pick<IBidInvoiceReader, "findByPaymentIds">;
  lots: Pick<ILotRepository, "findById">;
  accounts: Pick<ILegalEntityRepository, "findById">;
  memberships: Pick<IBidMembershipReader, "findActiveMemberRole">;
  limits: PaymentTierLimits;
  addressing: { resolveForPayment(paymentId: string): Promise<InvoiceAddressingResult> };
  metrics: { record(event: string): void };
  log: { warn(fields: Record<string, unknown>, message: string): void };
};

/**
 * Reads the payment-due email's facts from the same places as the invoice PDF and the purchase
 * page: the stored invoice (number, lines, total, due date), the lot, and the bill-to the
 * accounting side resolves for the buyer account. The bill-to and number are read only for a
 * payer; an informed member never receives them.
 */
export class PaymentInvoiceDetailsReader implements IPaymentInvoiceDetails {
  constructor(private readonly deps: PaymentInvoiceDetailsDeps) {}

  async forPayment(request: PaymentInvoiceRequest): Promise<PaymentInvoiceLookup> {
    const { paymentId, lotId } = request;
    const { invoices, lots, accounts, addressing, metrics, log } = this.deps;
    const invoice = (await invoices.findByPaymentIds([paymentId])).get(paymentId);
    const lot = await lots.findById(lotId);
    if (!invoice || !lot) {
      metrics.record(INVOICE_EMAIL_INVOICE_MISSING_EVENT);
      log.warn(
        { event: INVOICE_EMAIL_INVOICE_MISSING_EVENT, paymentId, lotId },
        "The payment-due email has no stored invoice or lot to read; it will be retried",
      );
      throw new PaymentInvoiceUnavailableError(paymentId);
    }
    const skip = this.skipReason(request, invoice);
    if (skip) {
      metrics.record(INVOICE_EMAIL_SKIPPED_EVENT);
      log.warn(
        {
          event: INVOICE_EMAIL_SKIPPED_EVENT,
          paymentId,
          lotId,
          invoiceId: invoice.id,
          reason: skip,
        },
        "The payment-due email is not sent: the invoice is not one this notice may show",
      );
      return { kind: "skip", reason: skip };
    }

    const viewer = await this.viewerOf(request, invoice.buyerLegalEntityId);
    const account = await accounts.findById(invoice.buyerLegalEntityId);
    const billTo =
      viewer === "payer" ? (await addressing.resolveForPayment(paymentId)).billTo : null;
    const lineSum = invoice.lines.reduce((sum, line) => sum + line.amountPence, 0);
    const linesAddUp = lineSum === invoice.totalPence;
    if (!linesAddUp) {
      // The PDF refuses such an invoice outright; the email says only the total and finance is told.
      metrics.record(INVOICE_EMAIL_LINES_MISMATCH_EVENT);
      log.warn(
        {
          event: INVOICE_EMAIL_LINES_MISMATCH_EVENT,
          paymentId,
          invoiceId: invoice.id,
          lineSumPence: lineSum,
          totalPence: invoice.totalPence,
        },
        "Invoice lines do not add up to the total; the payment-due email shows the total only",
      );
    }
    return {
      kind: "ready",
      details: {
        viewer,
        accountName: account ? billedToName(account) : (billTo?.billToName ?? ""),
        number: viewer === "payer" ? invoice.number : null,
        totalPence: invoice.totalPence,
        dueAt: invoice.dueAt,
        lines: linesAddUp ? invoice.lines : [],
        lot: { title: lot.title, lotNumber: lot.lotNumber },
        billTo,
        payWith: this.payWithFor(invoice.totalPence),
      },
    };
  }

  private payWithFor(totalPence: number): PaymentInvoiceDetails["payWith"] {
    const { limits } = this.deps;
    const available = new Set(
      paymentMethodsFor(totalPence, limits)
        .filter((option) => option.available)
        .map((option) => option.method),
    );
    return {
      card: available.has("card"),
      bankTransfer: available.has("bank_transfer"),
      checkedFirst: needsManualReviewGate(totalPence, limits, false),
    };
  }

  private skipReason(
    request: PaymentInvoiceRequest,
    invoice: { lotId: string; buyerLegalEntityId: string; voidedAt: Date | null },
  ): "voided" | "other_lot" | "other_account" | null {
    if (invoice.voidedAt !== null) return "voided";
    if (invoice.lotId !== request.lotId) return "other_lot";
    if (request.buyerLegalEntityId && invoice.buyerLegalEntityId !== request.buyerLegalEntityId) {
      return "other_account";
    }
    return null;
  }

  private async viewerOf(
    request: PaymentInvoiceRequest,
    buyerLegalEntityId: string,
  ): Promise<InvoiceViewer> {
    // The billing inbox is the finance team's own address: a payer copy.
    if (request.recipientUserId === null) return "payer";
    const role = await this.deps.memberships.findActiveMemberRole(
      request.recipientUserId,
      buyerLegalEntityId,
    );
    return role !== null && entityRoleCan(role, "entity.finance.write") ? "payer" : "informed";
  }
}
