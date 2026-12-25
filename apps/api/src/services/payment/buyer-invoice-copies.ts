import type { IBuyerInvoiceReader } from "@auction/persistence/interfaces";
import type { IErrorReporter } from "../interfaces/error-handling.js";

/**
 * What a buyer's payment row shows of its invoice, by the same rule as the purchase page's invoice
 * card (accounting-domain `invoiceStandingOf`):
 * - `books`: Books issued it live and LAX holds its stored copy; `documentId` is that copy.
 * - `lax`: Books is not live for Bid (off, rehearsing, or the test organisation), so it is LAX's
 *   own invoice, shown at `/purchases/<lot>/invoice`; `number` is its own number once assigned.
 * An invoice that is preparing, delayed or cancelled has no copy at all.
 */
export type BuyerInvoiceCopy =
  | { kind: "books"; number: string; documentId: string }
  | { kind: "lax"; number: string | null; documentId: null };

/** The invoices a buyer is shown for these payments, by payment id. A payment without one is absent. */
export interface IBuyerInvoiceCopies {
  forPayments(
    payments: ReadonlyArray<{ id: string; invoiceId?: string | null }>,
  ): Promise<Map<string, BuyerInvoiceCopy>>;
}

export type BuyerInvoiceCopiesDeps = {
  invoices: IBuyerInvoiceReader;
  errorReporter?: IErrorReporter | undefined;
};

/**
 * Reads the buyer's invoices for a list of payments in ONE query (the persistence reader holds the
 * SQL form of the standing rule, shared with the Bid portfolio and workspace search), from LAX's
 * own tables only. An unreadable record is reported and leaves the rows without an invoice, so no
 * link is ever offered that cannot be followed and the list still loads.
 */
export class BooksBuyerInvoiceCopies implements IBuyerInvoiceCopies {
  constructor(private readonly deps: BuyerInvoiceCopiesDeps) {}

  async forPayments(
    payments: ReadonlyArray<{ id: string; invoiceId?: string | null }>,
  ): Promise<Map<string, BuyerInvoiceCopy>> {
    const out = new Map<string, BuyerInvoiceCopy>();
    const withInvoice = payments.filter(
      (p): p is { id: string; invoiceId: string } => typeof p.invoiceId === "string",
    );
    if (withInvoice.length === 0) return out;
    let byInvoice: Awaited<ReturnType<IBuyerInvoiceReader["readMany"]>>;
    try {
      byInvoice = await this.deps.invoices.readMany(withInvoice.map((p) => p.invoiceId));
    } catch (cause) {
      this.deps.errorReporter?.report({
        message: "Buyer invoices could not be read for the payments list",
        status: 500,
        code: "buyer_invoice_copies_unreadable",
        severity: "error",
        cause,
      });
      return out;
    }
    for (const p of withInvoice) {
      const copy = byInvoice.get(p.invoiceId);
      if (copy) out.set(p.id, copy);
    }
    return out;
  }
}
