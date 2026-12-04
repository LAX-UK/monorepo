import type { IBidInvoiceReader, ILotRepository } from "@auction/persistence/interfaces";
import type { BillToContext, InvoiceLine } from "@auction/types";
import type { InvoiceAddressingResult } from "../services/invoice-addressing.js";

/** What the payment-due email says about one invoice, as stored; nothing here is recomputed. */
export type PaymentInvoiceDetails = {
  /** `null` until the invoice document has been issued and given its number. */
  number: string | null;
  totalPence: number;
  dueAt: Date;
  lines: readonly InvoiceLine[];
  lot: { title: string; lotNumber: number | null };
  billTo: BillToContext;
};

export interface IPaymentInvoiceDetails {
  /** `null` when the payment has no stored invoice (or the lot is gone). */
  forPayment(paymentId: string, lotId: string): Promise<PaymentInvoiceDetails | null>;
}

/**
 * Reads the payment-due email's facts from the same places as the invoice PDF and the purchase
 * page: the stored invoice (number, lines, total, due date), the lot, and the bill-to the
 * accounting side already resolves for the buyer account (organisation or person).
 */
export class PaymentInvoiceDetailsReader implements IPaymentInvoiceDetails {
  constructor(
    private readonly invoices: Pick<IBidInvoiceReader, "findByPaymentIds">,
    private readonly lots: Pick<ILotRepository, "findById">,
    private readonly addressing: {
      resolveForPayment(paymentId: string): Promise<InvoiceAddressingResult>;
    },
  ) {}

  async forPayment(paymentId: string, lotId: string): Promise<PaymentInvoiceDetails | null> {
    const invoice = (await this.invoices.findByPaymentIds([paymentId])).get(paymentId);
    const lot = await this.lots.findById(lotId);
    if (!invoice || !lot) return null;
    const { billTo } = await this.addressing.resolveForPayment(paymentId);
    return {
      number: invoice.number,
      totalPence: invoice.totalPence,
      dueAt: invoice.dueAt,
      lines: invoice.lines,
      lot: { title: lot.title, lotNumber: lot.lotNumber },
      billTo,
    };
  }
}
