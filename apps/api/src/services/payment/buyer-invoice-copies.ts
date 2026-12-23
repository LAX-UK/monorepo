import { booksTargetMode, invoiceStanding } from "@auction/accounting-domain";
import type {
  IAccountingSourceSettingReader,
  IBidInvoiceBooksReader,
} from "@auction/persistence/interfaces";

/** What a buyer's payment row shows of its invoice: Books' number and LAX's stored copy. */
export type BuyerInvoiceCopy = { number: string; documentId: string };

/** The invoices Books issued for these payments, by payment id. A payment without one is absent. */
export interface IBuyerInvoiceCopies {
  forPayments(
    payments: ReadonlyArray<{ id: string; invoiceId?: string | null }>,
  ): Promise<Map<string, BuyerInvoiceCopy>>;
}

export type BuyerInvoiceCopiesDeps = {
  books: IBidInvoiceBooksReader;
  settings: IAccountingSourceSettingReader;
  now: () => Date;
};

const READ_CHUNK = 10;

/**
 * The buyer's payment rows read their invoice from LAX's own copy of what Books issued, and from
 * nothing else. A row has one only when the purchase page would show one (the same standing rule): Bid is
 * aimed at Books live, the invoice is issued live under Books' number, LAX holds its copy (not a
 * rehearsal's), and the invoice is not cancelled. Anything else, an unreadable record included,
 * leaves the row without an invoice, so no link is ever offered that cannot be followed.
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
    const config = await this.deps.settings.read();
    const mode = config.ok ? booksTargetMode(config.value.bid) : null;
    if (mode !== "live") return out;
    const nowMs = this.deps.now().getTime();
    const invoiceIds = [...new Set(withInvoice.map((p) => p.invoiceId))];
    const byInvoice = new Map<string, BuyerInvoiceCopy>();
    for (let i = 0; i < invoiceIds.length; i += READ_CHUNK) {
      await Promise.all(
        invoiceIds.slice(i, i + READ_CHUNK).map(async (invoiceId) => {
          const books = await this.deps.books.read(invoiceId).catch(() => null);
          if (!books?.ok || !books.value) return;
          const { invoice, invoices } = books.value;
          const document = invoices.find((d) => d.targetMode === mode) ?? null;
          const standing = invoiceStanding(
            {
              raisedAtMs: invoice.raisedAt.getTime(),
              cancelledAtMs: invoice.voidedAt?.getTime() ?? null,
              booksMode: mode,
              document: document
                ? {
                    record: document.record,
                    copyStored: document.copy !== null && !document.copy.rehearsal,
                  }
                : null,
            },
            nowMs,
          );
          if (standing.kind === "issued" && document) {
            byInvoice.set(invoiceId, { number: standing.number, documentId: document.documentId });
          }
        }),
      );
    }
    for (const p of withInvoice) {
      const copy = byInvoice.get(p.invoiceId);
      if (copy) out.set(p.id, copy);
    }
    return out;
  }
}
