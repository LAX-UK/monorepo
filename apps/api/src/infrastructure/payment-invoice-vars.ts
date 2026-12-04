import { LONDON_TIME_ZONE } from "@auction/datetime";
import type { RecipientClock, TemplateVarsByName } from "@auction/email";
import { invoiceMoney } from "@auction/exports/documents";
import type { PaymentInvoiceDetails } from "./payment-invoice-details.reader.js";

type PaymentInvoiceVars = TemplateVarsByName["payment-invoice"];

export type PaymentInvoiceVarsInput = {
  details: PaymentInvoiceDetails;
  userName: string;
  clock: RecipientClock;
  /** The purchase page for this lot on the product's own host. */
  invoiceUrl: string;
  /** Where each kind of account adds the billing address that goes on its invoices. */
  addBillingAddressUrls: { individual: string; organisation: string };
};

/** "Lot 12 · Title", or the title alone for a lot without a number. */
function lotTitleLine(lot: { title: string; lotNumber: number | null }): string {
  return lot.lotNumber === null ? lot.title : `Lot ${lot.lotNumber} · ${lot.title}`;
}

/**
 * The payment-due email's variables. Figures come from the stored invoice and are formatted the
 * way the invoice PDF formats them; the due moment is the invoice's own due date, shown in
 * London time and on the reader's clock. Only a payer gets the bill-to, the invoice number and
 * the ways to pay: an informed member sees the lot, its lines and the total.
 */
export function paymentInvoiceVars(input: PaymentInvoiceVarsInput): PaymentInvoiceVars {
  const { details, userName, clock } = input;
  const due = clock.moment(details.dueAt, LONDON_TIME_ZONE);
  const payer = details.viewer === "payer";
  const { billTo } = details;
  return {
    userName,
    viewer: details.viewer,
    accountName: details.accountName,
    lot: {
      title: lotTitleLine(details.lot),
      lines: details.lines.map((line) => ({
        label: line.label,
        amount: invoiceMoney(line.amountPence),
      })),
    },
    total: invoiceMoney(details.totalPence),
    invoiceUrl: input.invoiceUrl,
    due,
    ...(clock.zoneNote ? { zoneNote: clock.zoneNote } : {}),
    ...(payer
      ? {
          invoiceNumber: details.number,
          payWith: details.payWith,
          ...(billTo
            ? {
                billTo,
                addBillingAddressUrl:
                  billTo.kind === "organisation"
                    ? input.addBillingAddressUrls.organisation
                    : input.addBillingAddressUrls.individual,
              }
            : {}),
        }
      : {}),
  };
}
